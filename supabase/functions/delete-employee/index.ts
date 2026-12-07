import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "ورود مدیر لازم است." }, 401);

  const adminClient = createClient(url, serviceKey, { auth: { persistSession: false } });
  const callerClient = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(authHeader.slice(7));
  if (callerError || !callerData.user) return json({ error: "نشست مدیر معتبر نیست." }, 401);

  const { data: callerProfile, error: callerProfileError } = await adminClient
    .from("user_profiles").select("role,active").eq("user_id", callerData.user.id).maybeSingle();
  if (callerProfileError || callerProfile?.role !== "admin" || callerProfile?.active !== true)
    return json({ error: "فقط مدیر فعال اجازه حذف کارمند را دارد." }, 403);

  let body: { user_id?: string };
  try { body = await req.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }
  const userId = String(body.user_id || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId))
    return json({ error: "شناسه کارمند معتبر نیست." }, 400);
  if (userId === callerData.user.id) return json({ error: "حساب مدیر فعلی قابل حذف نیست." }, 400);

  const { data: target, error: targetError } = await adminClient
    .from("user_profiles").select("role").eq("user_id", userId).maybeSingle();
  if (targetError) return json({ error: "خواندن حساب کارمند ناموفق بود: " + targetError.message }, 500);
  if (!target || target.role !== "employee") return json({ error: "فقط حساب کارمند قابل حذف است." }, 404);

  const { error: deactivateError } = await adminClient
    .from("user_profiles").update({ active: false, assigned_broker_uuid: null, broker_id: null }).eq("user_id", userId);
  if (deactivateError) return json({ error: "غیرفعال‌سازی کارمند ناموفق بود: " + deactivateError.message }, 500);

  const { error: revokeError } = await adminClient
    .from("user_devices").update({ status: "revoked" }).eq("user_id", userId);
  if (revokeError) return json({ error: "کارمند غیرفعال شد، اما لغو گوشی‌ها ناموفق بود: " + revokeError.message }, 500);

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);
  if (deleteError) return json({ error: "دسترسی کارمند غیرفعال شد، اما حذف حساب ورود انجام نشد: " + deleteError.message }, 500);

  await adminClient.from("user_profiles").delete().eq("user_id", userId);
  return json({ user_id: userId, message: "حساب کارمند حذف شد و دسترسی گوشی‌های او لغو گردید." });
});
