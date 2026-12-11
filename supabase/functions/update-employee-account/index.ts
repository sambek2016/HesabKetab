import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return json({ error: "تنظیمات سرور کامل نیست." }, 500);

    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "ورود مدیر لازم است." }, 401);

    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const caller = createClient(url, anonKey, { auth: { persistSession: false } });
    const { data: callerData, error: callerError } = await caller.auth.getUser(authHeader.slice(7));
    if (callerError || !callerData.user) return json({ error: "نشست مدیر معتبر نیست." }, 401);

    const { data: callerProfile, error: callerProfileError } = await admin
      .from("user_profiles").select("role,active").eq("user_id", callerData.user.id).maybeSingle();
    if (callerProfileError || callerProfile?.role !== "admin" || callerProfile.active !== true)
      return json({ error: "دسترسی مدیر تأیید نشد." }, 403);

    const body = await req.json();
    const userId = String(body.user_id || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const displayName = String(body.display_name || "").trim();
    const password = body.password == null ? "" : String(body.password);
    const activate = body.active === true;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId))
      return json({ error: "شناسه حساب معتبر نیست." }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return json({ error: "ایمیل معتبر وارد کن." }, 400);
    if (!displayName) return json({ error: "نام کارمند را وارد کن." }, 400);
    if (password && password.length < 8) return json({ error: "رمز جدید باید حداقل ۸ حرف باشد." }, 400);

    const { data: target, error: targetError } = await admin
      .from("user_profiles").select("role").eq("user_id", userId).maybeSingle();
    if (targetError || !target || target.role !== "employee")
      return json({ error: "حساب کارمند پیدا نشد یا قابل ویرایش نیست." }, 404);

    const { data: currentAuth, error: authReadError } = await admin.auth.admin.getUserById(userId);
    if (authReadError || !currentAuth.user) return json({ error: "حساب ورود پیدا نشد." }, 404);

    // Enforce one email per employee account; exclude this user's own identity.
    const { data: duplicates, error: duplicateError } = await admin
      .from("user_profiles").select("user_id").ilike("email", email).neq("user_id", userId).limit(1);
    if (duplicateError) return json({ error: "بررسی یکتایی ایمیل ناموفق بود." }, 500);
    if (duplicates && duplicates.length) return json({ error: "این ایمیل قبلاً برای حساب دیگری ثبت شده است." }, 409);

    const attrs: Record<string, unknown> = {
      email,
      email_confirm: true,
      user_metadata: { ...(currentAuth.user.user_metadata || {}), display_name: displayName },
      ...(activate ? { ban_duration: "none" } : {}),
    };
    if (password) attrs.password = password;

    const { data: updated, error: updateError } = await admin.auth.admin.updateUserById(userId, attrs);
    if (updateError || !updated.user) {
      console.error("AUTH_UPDATE_ERROR", updateError);
      return json({ error: updateError?.message || "تغییر حساب ورود ناموفق بود." }, 400);
    }

    const { error: profileUpdateError } = await admin.from("user_profiles")
      .update({ display_name: displayName, email, ...(activate ? { active: true } : {}), updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    if (profileUpdateError) {
      console.error("PROFILE_UPDATE_ERROR", profileUpdateError);
      return json({ error: "حساب ورود تغییر کرد، اما ذخیره پروفایل ناموفق بود؛ دوباره تلاش کن." }, 500);
    }

    return json({ user_id: userId, email, display_name: displayName, password_changed: !!password, reactivated: activate });
  } catch (error) {
    console.error("UPDATE_EMPLOYEE_ACCOUNT_ERROR", error);
    return json({ error: "خطای غیرمنتظره هنگام تغییر تنظیمات کارمند." }, 500);
  }
});