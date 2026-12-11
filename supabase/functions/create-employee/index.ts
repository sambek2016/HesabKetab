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
  const token = authHeader.slice(7);
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || !callerData.user) return json({ error: "نشست مدیر معتبر نیست." }, 401);

  const { data: callerProfile, error: profileError } = await adminClient
    .from("user_profiles").select("role,active").eq("user_id", callerData.user.id).maybeSingle();
  if (profileError || callerProfile?.role !== "admin" || callerProfile?.active !== true)
    return json({ error: "فقط مدیر فعال اجازه ساخت حساب کارمند را دارد." }, 403);

  let body: { email?: string; password?: string; display_name?: string; broker_id?: number | null; allowed_modules?: unknown };
  try { body = await req.json(); } catch { return json({ error: "اطلاعات ارسالی معتبر نیست." }, 400); }

  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const displayName = String(body.display_name || "").trim();
  const brokerId = body.broker_id == null ? null : Number(body.broker_id);
  const allowedModuleKeys = [
    "exchange", "remittances", "parties", "customers", "brokers", "payments",
    "expenses", "reportCenter", "reports", "balance", "activity", "settings",
    "backup", "pinSettings", "support", "reminders", "appearance",
  ];
  let allowedModules: string[] = allowedModuleKeys;
  if (body.allowed_modules !== undefined) {
    if (!Array.isArray(body.allowed_modules) ||
        body.allowed_modules.some((module) => typeof module !== "string" || !allowedModuleKeys.includes(module))) {
      return json({ error: "فهرست بخش‌های مجاز معتبر نیست." }, 400);
    }
    allowedModules = [...new Set(body.allowed_modules as string[])];
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "ایمیل معتبر وارد کن." }, 400);
  if (password.length < 8) return json({ error: "رمز عبور باید حداقل ۸ حرف یا عدد باشد." }, 400);
  if (!displayName) return json({ error: "نام کارمند را وارد کن." }, 400);
  if (brokerId !== null && (!Number.isSafeInteger(brokerId) || brokerId <= 0))
    return json({ error: "شناسه صراف معتبر نیست." }, 400);

  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { display_name: displayName },
  });
  if (createError || !created.user) return json({ error: createError?.message || "ساخت حساب انجام نشد." }, 400);

  const { error: updateError } = await adminClient.from("user_profiles")
    .update({ display_name: displayName, role: "employee", broker_id: brokerId, active: false, allowed_modules: allowedModules })
    .eq("user_id", created.user.id);
  if (updateError) {
    await adminClient.auth.admin.deleteUser(created.user.id);
    return json({ error: "پروفایل کارمند ساخته نشد: " + updateError.message }, 500);
  }

  return json({ user_id: created.user.id, email, display_name: displayName, message: "حساب کارمند ساخته شد." }, 201);
});
