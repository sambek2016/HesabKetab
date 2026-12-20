import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
  "Content-Type": "application/json",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405, headers: corsHeaders });

  try {
    const body = await req.json();
    const eventId = typeof body?.event_id === "string" ? body.event_id : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(eventId)) {
      return Response.json({ error: "invalid_event_id" }, { status: 400, headers: corsHeaders });
    }

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
      ?? (() => {
        const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
        if (!raw) return "";
        try { return JSON.parse(raw).default ?? ""; } catch { return ""; }
      })();
    if (!url || !serviceKey) throw new Error("Supabase server credentials are unavailable");

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: event, error: eventError } = await admin
      .from("remittance_push_outbox")
      .select("id, broker_uuid, recipient_user_id, event_type, tracking_number, amount, currency_code, sent_at")
      .eq("id", eventId)
      .maybeSingle();
    if (eventError) throw eventError;
    if (!event) return Response.json({ ok: true, ignored: true }, { headers: corsHeaders });
    if (event.sent_at) return Response.json({ ok: true, duplicate: true }, { headers: corsHeaders });

    const managerPaidEvent = event.event_type === "incoming_paid" && Boolean(event.recipient_user_id);
    const { data: candidates, error: devicesError } = await admin
      .from("push_devices").select("id, user_id, device_id, expo_push_token")
      .eq(managerPaidEvent ? "user_id" : "broker_uuid", managerPaidEvent ? event.recipient_user_id : event.broker_uuid)
      .eq("active", true);
    if (devicesError) throw devicesError;
    const userIds = [...new Set((candidates ?? []).map((d) => d.user_id))];
    const deviceIds = [...new Set((candidates ?? []).map((d) => d.device_id))];
    const [{ data: profiles, error: profilesError }, { data: approvedDevices, error: approvalsError }] = await Promise.all([
      userIds.length ? (managerPaidEvent
        ? admin.from("user_profiles").select("user_id").in("user_id", userIds).eq("active", true).eq("role", "admin")
        : admin.from("user_profiles").select("user_id").in("user_id", userIds).eq("active", true).eq("role", "employee").eq("assigned_broker_uuid", event.broker_uuid))
        : Promise.resolve({ data: [], error: null }),
      deviceIds.length ? admin.from("user_devices").select("id").in("id", deviceIds).eq("status", "approved") : Promise.resolve({ data: [], error: null }),
    ]);
    if (profilesError) throw profilesError;
    if (approvalsError) throw approvalsError;
    const activeUsers = new Set((profiles ?? []).map((p) => p.user_id));
    const approvedIds = new Set((approvedDevices ?? []).map((d) => d.id));
    const recipients = (candidates ?? []).filter((d) => activeUsers.has(d.user_id) && approvedIds.has(d.device_id));

    const title = event.event_type === "incoming_paid" ? "حواله پرداخت شد" : "حواله دریافتی جدید";
    const tracking = event.tracking_number ? `شماره حواله: ${event.tracking_number}` : "یک حواله دریافتی ثبت شد.";
    const amount = event.amount != null ? `مبلغ: ${event.amount} ${event.currency_code ?? ""}` : "";
    const messages = recipients.map((device) => ({
      to: device.expo_push_token,
      title,
      body: [tracking, amount].filter(Boolean).join(" — "),
      sound: "default",
      priority: "high",
      channelId: "remittance-events-v2",
      data: { eventId: event.id, eventType: event.event_type, trackingNumber: event.tracking_number },
    }));

    let ticketResults: unknown[] = [];
    for (let i = 0; i < messages.length; i += 100) {
      const response = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(messages.slice(i, i + 100)),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(`Expo push gateway failed: ${response.status}`);
      ticketResults = ticketResults.concat(result.data ?? []);
    }

    const { error: markError } = await admin
      .from("remittance_push_outbox")
      .update({ sent_at: new Date().toISOString(), recipient_count: messages.length, ticket_results: ticketResults })
      .eq("id", event.id)
      .is("sent_at", null);
    if (markError) throw markError;
    return Response.json({ ok: true, recipients: messages.length }, { headers: corsHeaders });
  } catch (error) {
    console.error("remittance push dispatch failed", error);
    return Response.json({ error: "dispatch_failed" }, { status: 500, headers: corsHeaders });
  }
});