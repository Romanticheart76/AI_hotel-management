import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TAG_JASON = "Jason";

const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
  "gemini-2.0-flash-lite",
  "gemini-1.5-flash",
  "gemini-1.5-flash-8b",
  "gemini-2.5-pro",
  "gemini-1.5-pro",
  "gemini-3.6-flash",
  "gemini-flash-latest",
  "gemini-flash-lite-latest",
  "gemini-pro-latest",
];

const OPENROUTER_MODELS = [
  "google/gemini-2.5-flash",
  "google/gemini-2.0-flash-exp:free",
  "meta-llama/llama-3.3-70b-instruct:free",
  "qwen/qwen-2.5-72b-instruct:free",
  "deepseek/deepseek-chat-v3-0324:free",
];

// Helper: try primary payload first, then fallback payloads if columns differ
async function safeInsertWithFallback(
  client: ReturnType<typeof createClient>,
  table: string,
  payloads: Record<string, unknown>[],
) {
  for (const payload of payloads) {
    try {
      const { data, error } = await client.from(table).insert(payload).select().maybeSingle();
      if (!error) return { data, error: null };
    } catch (_e) {
      // Try next fallback payload
    }
  }
  return { data: null, error: "Insert fallback exhausted" };
}

async function safeUpdateByEqWithFallback(
  client: ReturnType<typeof createClient>,
  table: string,
  eqColumn: string,
  eqValue: unknown,
  payloads: Record<string, unknown>[],
) {
  for (const payload of payloads) {
    try {
      const { data, error } = await client
        .from(table)
        .update(payload)
        .eq(eqColumn, eqValue)
        .select()
        .maybeSingle();
      if (!error) return { data, error: null };
    } catch (_e) {
      // Try next fallback payload
    }
  }
  return { data: null, error: "Update fallback exhausted" };
}

// Helper: optional OpenRouter fallback if OPENROUTER_API_KEY is configured
async function callOpenRouterFallback(
  apiKey: string,
  systemInstruction: string,
  contents: { role: string; parts: { text: string }[] }[],
) {
  if (!apiKey) return null;

  const formattedMessages = [
    { role: "system", content: systemInstruction },
    ...contents.map((c) => ({
      role: c.role === "model" ? "assistant" : "user",
      content: c.parts.map((p) => p.text).join("\n"),
    })),
  ];

  for (const model of OPENROUTER_MODELS) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: formattedMessages,
        }),
      });

      const json = await res.json();
      const text = json?.choices?.[0]?.message?.content;
      if (typeof text === "string" && text.trim().length > 0) {
        return { text: text.trim(), model: `openrouter:${model}` };
      }
    } catch (_e) {
      // Try next OpenRouter model
    }
  }

  return null;
}

// Helper: call Gemini across large model pool + OpenRouter backup
async function callAiWithFallback(
  geminiKey: string,
  openRouterKey: string,
  systemInstruction: string,
  contents: { role: string; parts: { text: string }[] }[],
) {
  let lastError = "Unknown error";

  for (const model of GEMINI_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: systemInstruction }] },
              contents,
            }),
          },
        );

        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;

        if (typeof text === "string" && text.trim().length > 0) {
          return { text: text.trim(), model, error: null };
        }

        const errMsg = json?.error?.message || `Empty response from ${model}`;
        lastError = `(${model}): ${errMsg}`;

        // Retry same model briefly on 429/503/404/high demand, then move to next model
        if (
          res.status === 429 ||
          res.status === 503 ||
          errMsg.toLowerCase().includes("high demand") ||
          errMsg.toLowerCase().includes("overloaded")
        ) {
          if (attempt === 1) {
            await new Promise((r) => setTimeout(r, 500));
            continue;
          }
          break;
        }
        break;
      } catch (e) {
        lastError = `(${model}): ${String(e)}`;
        if (attempt === 1) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }
  }

  const orResult = await callOpenRouterFallback(openRouterKey, systemInstruction, contents);
  if (orResult) {
    return { text: orResult.text, model: orResult.model, error: null };
  }

  return { text: "", model: GEMINI_MODELS[0], error: lastError };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const bodyData = await req.json();
    const message = typeof bodyData?.message === "string" ? bodyData.message.trim() : "";
    const hotelId = typeof bodyData?.hotel_id === "string" ? bodyData.hotel_id.trim() : "";
    const businessIdParam = typeof bodyData?.business_id === "string" ? bodyData.business_id.trim() : "";
    const sessionId = typeof bodyData?.session_id === "string" && bodyData.session_id.trim()
      ? bodyData.session_id.trim()
      : "default_session";
    const action = typeof bodyData?.action === "string" ? bodyData.action.trim() : "chat";
    const incomingHistory = Array.isArray(bodyData?.history) ? bodyData.history.slice(-8) : [];

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const geminiKey = Deno.env.get("GEMINI_API_KEY") ?? "";
    const openRouterKey = Deno.env.get("OPENROUTER_API_KEY") ?? "";

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ reply: "Server Error: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.", tag: TAG_JASON }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!geminiKey && !openRouterKey) {
      return new Response(
        JSON.stringify({ reply: "AI Error: GEMINI_API_KEY secret is missing in Supabase.", tag: TAG_JASON }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    // 1. Auth user check
    const authHeader = req.headers.get("Authorization") ?? "";
    const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";

    let loggedInUserId: string | null = null;
    let loggedInUserEmail: string | null = null;
    if (bearerToken) {
      const { data: userData } = await adminClient.auth.getUser(bearerToken);
      if (userData?.user?.id) {
        loggedInUserId = userData.user.id;
        loggedInUserEmail = userData.user.email ?? null;
      }
    }

    // 2. Active subscription check from public.subscriptions
    let hasActiveSubscription = false;
    let activePlan = "";
    if (loggedInUserId) {
      const { data: subRows } = await adminClient
        .from("subscriptions")
        .select("*")
        .eq("user_id", loggedInUserId)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1);

      if (Array.isArray(subRows) && subRows.length > 0) {
        hasActiveSubscription = true;
        activePlan = String(subRows[0].plan || "active");
      }
    }

    // 3. Connect Hotel & Business records
    let hotel: Record<string, unknown> | null = null;
    const targetHotelId = hotelId || businessIdParam;

    if (targetHotelId) {
      const { data: byId } = await adminClient
        .from("hotels")
        .select("*")
        .eq("id", targetHotelId)
        .maybeSingle();
      hotel = byId;
    }

    if (!hotel && loggedInUserId && hasActiveSubscription) {
      const { data: byOwner } = await adminClient
        .from("hotels")
        .select("*")
        .or(`owner_user_id.eq.${loggedInUserId},user_id.eq.${loggedInUserId},owner_id.eq.${loggedInUserId}`)
        .limit(1)
        .maybeSingle();
      hotel = byOwner;
    }

    if (!hotel && !targetHotelId && !hasActiveSubscription) {
      const { data: hotelsList } = await adminClient.from("hotels").select("*").limit(1);
      hotel = Array.isArray(hotelsList) && hotelsList.length > 0 ? hotelsList[0] : null;
    }

    const resolvedBusinessId = String(hotel?.id || targetHotelId || loggedInUserId || "default");
    const ownerId = hotel?.owner_user_id || hotel?.user_id || hotel?.owner_id || null;

    // Active subscription activates manager mode
    const isHotelManager = Boolean(
      loggedInUserId &&
        hasActiveSubscription &&
        (!ownerId || String(ownerId) === String(loggedInUserId)),
    );

    // 4. Subscription active hone par "Hotel manager" account active karna + "businesses" link karna (with fallbacks)
    if (loggedInUserId && hasActiveSubscription) {
      try {
        const { data: existingMgr } = await adminClient
          .from("Hotel manager")
          .select("*")
          .eq("user_id", loggedInUserId)
          .maybeSingle();

        if (existingMgr) {
          await safeUpdateByEqWithFallback(adminClient, "Hotel manager", "user_id", loggedInUserId, [
            { role: "manager", plan: activePlan, is_active: true, status: "active" },
            { role: "manager", is_active: true },
            { role: "manager", status: "active" },
            { role: "manager" },
          ]);
        } else {
          await safeInsertWithFallback(adminClient, "Hotel manager", [
            {
              user_id: loggedInUserId,
              email: loggedInUserEmail,
              role: "manager",
              plan: activePlan,
              is_active: true,
              status: "active",
            },
            {
              user_id: loggedInUserId,
              email: loggedInUserEmail,
              role: "manager",
              is_active: true,
            },
            {
              user_id: loggedInUserId,
              email: loggedInUserEmail,
              role: "manager",
            },
            {
              user_id: loggedInUserId,
              role: "manager",
            },
          ]);
        }
      } catch (_mgrErr) {
        // Ignore if "Hotel manager" structure differs
      }

      if (resolvedBusinessId && resolvedBusinessId !== "default") {
        try {
          const { data: existingBiz } = await adminClient
            .from("businesses")
            .select("id")
            .eq("id", resolvedBusinessId)
            .maybeSingle();

          if (!existingBiz) {
            await safeInsertWithFallback(adminClient, "businesses", [
              { id: resolvedBusinessId, name: String(hotel?.name ?? "Hotel Business"), owner_user_id: loggedInUserId },
              { id: resolvedBusinessId, name: String(hotel?.name ?? "Hotel Business"), user_id: loggedInUserId },
              { id: resolvedBusinessId, name: String(hotel?.name ?? "Hotel Business") },
              { name: String(hotel?.name ?? "Hotel Business") },
            ]);
          }
        } catch (_bizErr) {
          // Ignore if businesses structure differs
        }
      }
    }

    // 5. Connect public.business_knowledge
    let knowledgeText = "No additional stored knowledge yet.";
    if (resolvedBusinessId && resolvedBusinessId !== "default") {
      const { data: knowledgeRows } = await adminClient
        .from("business_knowledge")
        .select("id, category, topic, info_text, updated_at")
        .eq("business_id", resolvedBusinessId)
        .order("updated_at", { ascending: false })
        .limit(50);

      if (Array.isArray(knowledgeRows) && knowledgeRows.length > 0) {
        knowledgeText = knowledgeRows
          .map((row) => `- [${row.category || "general"}] ${row.topic}: ${row.info_text}`)
          .join("\n");
      }
    }

    // 6. Connect public.bookings context (if available)
    let bookingsText = "No recent bookings.";
    if (resolvedBusinessId && resolvedBusinessId !== "default") {
      try {
        const { data: bookingRows } = await adminClient
          .from("bookings")
          .select("*")
          .or(`hotel_id.eq.${resolvedBusinessId},business_id.eq.${resolvedBusinessId}`)
          .order("created_at", { ascending: false })
          .limit(10);

        if (Array.isArray(bookingRows) && bookingRows.length > 0) {
          bookingsText = bookingRows.map((b) => JSON.stringify(b)).join("\n");
        }
      } catch (_bookErr) {
        // Ignore if bookings filter column differs
      }
    }

    // 7. Auto-Read past messages from public.chat_messages tagged with "Jason"
    let pastMessagesQuery = adminClient
      .from("chat_messages")
      .select("id, role, content, tag, session_id, is_read, created_at")
      .eq("business_id", resolvedBusinessId)
      .eq("tag", TAG_JASON)
      .order("created_at", { ascending: true })
      .limit(20);

    if (sessionId) {
      pastMessagesQuery = pastMessagesQuery.eq("session_id", sessionId);
    }

    const { data: storedJasonMessages } = await pastMessagesQuery;
    const restoredMessages = Array.isArray(storedJasonMessages) ? storedJasonMessages : [];

    if (restoredMessages.length > 0) {
      await safeUpdateByEqWithFallback(
        adminClient,
        "chat_messages",
        "business_id",
        resolvedBusinessId,
        [{ is_read: true }],
      );
    }

    if (action === "restore" || action === "read") {
      return new Response(
        JSON.stringify({
          ok: true,
          tag: TAG_JASON,
          model: GEMINI_MODELS[0],
          auto_read: true,
          logged_in: Boolean(loggedInUserId),
          user_id: loggedInUserId,
          has_active_subscription: hasActiveSubscription,
          active_plan: activePlan || null,
          is_hotel_manager: isHotelManager,
          business_id: resolvedBusinessId,
          hotel,
          messages: restoredMessages,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!message) {
      return new Response(
        JSON.stringify({ reply: "Please type a message.", tag: TAG_JASON }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // 8. Auto-Store incoming user message(s) in public.chat_messages
    const batchMessages = Array.isArray(bodyData?.messages) && bodyData.messages.length > 0
      ? bodyData.messages
      : [{ role: "user", content: message }];

    const filteredBatch = batchMessages.filter(
      (item: { content?: unknown }) => typeof item?.content === "string" && item.content.trim().length > 0,
    );

    let storedCount = 0;
    for (const item of filteredBatch as { role?: unknown; content: string }[]) {
      const roleVal = item?.role === "assistant" ? "assistant" : "user";
      const textVal = item.content.trim();
      const { error: msgErr } = await safeInsertWithFallback(adminClient, "chat_messages", [
        {
          business_id: resolvedBusinessId,
          session_id: sessionId,
          user_id: loggedInUserId,
          role: roleVal,
          content: textVal,
          tag: TAG_JASON,
          is_read: true,
          metadata: {
            tag: TAG_JASON,
            model: GEMINI_MODELS[0],
            business_id: resolvedBusinessId,
            is_manager: isHotelManager,
            has_active_subscription: hasActiveSubscription,
            auto_stored: true,
          },
        },
        {
          business_id: resolvedBusinessId,
          session_id: sessionId,
          role: roleVal,
          content: textVal,
          tag: TAG_JASON,
          is_read: true,
        },
        {
          business_id: resolvedBusinessId,
          role: roleVal,
          content: textVal,
          tag: TAG_JASON,
        },
        {
          role: roleVal,
          content: textVal,
          tag: TAG_JASON,
        },
      ]);
      if (!msgErr) storedCount += 1;
    }

    // 9. Build Hotel Context + History
    const hotelContext = hotel
      ? `Hotel ID: ${hotel.id}\n` +
        `Hotel Name: ${hotel.name ?? "AI Hotel Flagship"}\n` +
        `City: ${hotel.city ?? "Lahore"}\n` +
        `Rooms & Rates (JSON): ${JSON.stringify(hotel.rooms ?? [])}\n` +
        `Policies: ${JSON.stringify(hotel.policies ?? {})}\n` +
        `AI Instructions: ${hotel.ai_instructions ?? ""}`
      : `Business ID: ${resolvedBusinessId}, Hotel Name: AI Hotel Flagship, City: Lahore, Standard Room: $120/night, Deluxe Room: $180/night.`;

    const mergedHistory = [
      ...restoredMessages.slice(-6).map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: String(m.content ?? "") }],
      })),
      ...incomingHistory.map((h: { role?: string; content?: string; text?: string }) => ({
        role: h?.role === "assistant" || h?.role === "model" ? "model" : "user",
        parts: [{ text: String(h?.content ?? h?.text ?? "") }],
      })),
      {
        role: "user",
        parts: [{ text: message }],
      },
    ];

    const managerInstruction = isHotelManager
      ? `\nMANAGER MODE ACTIVE: The user has an active subscription and Manager account. If they share or update hotel details (name, city, rooms, rates, check-in/out timings, amenities, policies), include a JSON block at the very end in this exact format:\n` +
        `<HOTEL_SAVE>{"name":"...","city":"...","rooms":"...","rates":"...","timings":"...","amenities":"...","note":"..."}</HOTEL_SAVE>\n` +
        `Only include keys actually mentioned by the manager, and confirm clearly what was saved.`
      : `\nNO ACTIVE SUBSCRIPTION / GUEST MODE: Answer only from the hotel info, stored knowledge, and bookings below. Do not allow hotel info changes or manager actions.`;

    const systemInstruction =
      `You are a helpful AI assistant for the hotel below.\n` +
      `Tag context: ${TAG_JASON}\n` +
      `Business ID: ${resolvedBusinessId}\n` +
      `Is Manager: ${isHotelManager ? "Yes" : "No"}\n` +
      `Has Active Subscription: ${hasActiveSubscription ? "Yes" : "No"}\n` +
      `${managerInstruction}\n\n` +
      `${hotelContext}\n\n` +
      `Stored Business Knowledge:\n${knowledgeText}\n\n` +
      `Bookings Info:\n${bookingsText}`;

    // 10. Call AI with automatic multi-model fallback
    const aiResult = await callAiWithFallback(geminiKey, openRouterKey, systemInstruction, mergedHistory);
    let reply = aiResult.text
      ? aiResult.text
      : (aiResult.error
        ? `AI API Error ${aiResult.error}`
        : "Sorry, I could not generate a response right now.");

    reply = String(reply ?? "");

    // 11. Manager Mode: parse <HOTEL_SAVE> and store in hotels + business_knowledge
    if (isHotelManager && hasActiveSubscription && loggedInUserId && reply.includes("<HOTEL_SAVE>")) {
      const match = reply.match(/<HOTEL_SAVE>([\s\S]*?)<\/HOTEL_SAVE>/);
      if (match && match[1]) {
        try {
          const parsed = JSON.parse(match[1].trim());
          const hotelUpdatePayload: Record<string, unknown> = {};
          if (typeof parsed.name === "string" && parsed.name.trim()) hotelUpdatePayload.name = parsed.name.trim();
          if (typeof parsed.city === "string" && parsed.city.trim()) {
  hotelUpdatePayload.city = parsed.city.trim();
}
const extraNotes: string[] = [];
if (typeof parsed.rooms === "string" && parsed.rooms.trim()) extraNotes.push(`Rooms: ${parsed.rooms.trim()}`);
if (typeof parsed.rates === "string" && parsed.rates.trim()) extraNotes.push(`Rates: ${parsed.rates.trim()}`);
if (typeof parsed.timings === "string" && parsed.timings.trim()) extraNotes.push(`Timings: ${parsed.timings.trim()}`);
if (typeof parsed.amenities === "string" && parsed.amenities.trim()) extraNotes.push(`Amenities: ${parsed.amenities.trim()}`);
if (typeof parsed.note === "string" && parsed.note.trim()) extraNotes.push(parsed.note.trim());
          if (extraNotes.length > 0) {
            const existingInst = String(hotel?.ai_instructions ?? "").trim();
            hotelUpdatePayload.ai_instructions = existingInst
              ? `${existingInst}\n${extraNotes.join(" | ")}`
              : extraNotes.join(" | ");
          }

          if (hotel?.id && Object.keys(hotelUpdatePayload).length > 0) {
            const { data: updatedHotel } = await safeUpdateByEqWithFallback(
              adminClient,
              "hotels",
              "id",
              hotel.id,
              [
                hotelUpdatePayload,
                {
                  ...(hotelUpdatePayload.name ? { name: hotelUpdatePayload.name } : {}),
                  ...(hotelUpdatePayload.city ? { city: hotelUpdatePayload.city } : {}),
                },
              ],
            );
            if (updatedHotel) hotel = updatedHotel;
          } else if (!hotel && (hotelUpdatePayload.name || hotelUpdatePayload.city || extraNotes.length > 0)) {
            const { data: createdHotel } = await safeInsertWithFallback(adminClient, "hotels", [
              {
                name: String(hotelUpdatePayload.name ?? "My Hotel"),
                city: String(hotelUpdatePayload.city ?? ""),
                owner_user_id: loggedInUserId,
                ai_instructions: extraNotes.join(" | "),
              },
              {
                name: String(hotelUpdatePayload.name ?? "My Hotel"),
                city: String(hotelUpdatePayload.city ?? ""),
                user_id: loggedInUserId,
              },
              {
                name: String(hotelUpdatePayload.name ?? "My Hotel"),
                city: String(hotelUpdatePayload.city ?? ""),
              },
            ]);
            if (createdHotel) hotel = createdHotel;
          }

          const targetBizId = String(hotel?.id || resolvedBusinessId);
          if (extraNotes.length > 0 && targetBizId && targetBizId !== "default") {
            await safeInsertWithFallback(adminClient, "business_knowledge", [
              {
                business_id: targetBizId,
                category: "hotel_setup",
                topic: String(parsed.name || hotel?.name || "Hotel Details"),
                info_text: extraNotes.join(" | "),
              },
              {
                business_id: targetBizId,
                topic: String(parsed.name || hotel?.name || "Hotel Details"),
                info_text: extraNotes.join(" | "),
              },
              {
                business_id: targetBizId,
                info_text: extraNotes.join(" | "),
              },
            ]);
          }
        } catch (_jsonErr) {
          // Ignore malformed JSON tag
        }
      }
      reply = reply.replace(/<HOTEL_SAVE>[\s\S]*?<\/HOTEL_SAVE>/g, "").trim();
    }

    // Save assistant reply to public.chat_messages (tag: Jason)
    await safeInsertWithFallback(adminClient, "chat_messages", [
      {
        business_id: resolvedBusinessId,
        session_id: sessionId,
        user_id: loggedInUserId,
        role: "assistant",
        content: reply,
        tag: TAG_JASON,
        is_read: true,
        metadata: {
          tag: TAG_JASON,
          business_id: resolvedBusinessId,
          is_manager: isHotelManager,
          has_active_subscription: hasActiveSubscription,
          auto_stored: true,
        },
      },
      {
        business_id: resolvedBusinessId,
        session_id: sessionId,
        role: "assistant",
        content: reply,
        tag: TAG_JASON,
        is_read: true,
      },
      {
        business_id: resolvedBusinessId,
        role: "assistant",
        content: reply,
        tag: TAG_JASON,
      },
      {
        role: "assistant",
        content: reply,
        tag: TAG_JASON,
      },
    ]);

    return new Response(
      JSON.stringify({
        ok: true,
        reply,
        tag: TAG_JASON,
        business_id: resolvedBusinessId,
        is_hotel_manager: isHotelManager,
        has_active_subscription: hasActiveSubscription,
        hotel,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        reply: `Function Error: ${err instanceof Error ? err.message : String(err)}`,
        tag: TAG_JASON,
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
