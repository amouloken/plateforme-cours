// ============================================================
//  Fonction "mobile-payment" : crée un paiement Mobile Money
//  (Orange Money, MTN MoMo, Moov, Wave…) chez CinetPay pour un cours.
//  Appelée par le site quand un élève choisit "Mobile Money".
//  Le prix est lu dans la base (jamais envoyé par le navigateur).
//  Secrets nécessaires : CINETPAY_API_KEY, CINETPAY_SITE_ID, SITE_URL
// ============================================================
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const SITE_URL = Deno.env.get("SITE_URL")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const EUR_TO_FCFA = 655.957; // parité fixe euro / franc CFA (XAF et XOF)

// Pays acceptés et devise utilisée chez CinetPay (à garder cohérent avec assets/config.js)
const PAYS: Record<string, string> = {
  CM: "XAF",
  CI: "XOF", SN: "XOF", BJ: "XOF", TG: "XOF", BF: "XOF", ML: "XOF", NE: "XOF",
};
const INDICATIFS: Record<string, string> = {
  CM: "237", CI: "225", SN: "221", BJ: "229", TG: "228", BF: "226", ML: "223", NE: "227",
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Même calcul que priceFcfa() dans assets/app.js
function prixFcfa(course: { price_cents: number; price_fcfa: number | null; currency: string }): number {
  if (course.price_fcfa) return course.price_fcfa;
  if ((course.currency || "eur").toLowerCase() !== "eur") return 0;
  return Math.ceil((course.price_cents / 100) * EUR_TO_FCFA / 5) * 5;
}

// CinetPay refuse certains caractères dans la description
const nettoyer = (t: string) => t.replace(/[#/$_&]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  try {
    // 1. Qui est connecté ?
    const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const { data: { user } } = await admin.auth.getUser(token);
    if (!user) return json({ error: "Connexion requise." }, 401);

    // 2. Quel cours, quel pays ?
    const { course_id, country, phone } = await req.json();
    const devise = PAYS[String(country)];
    if (!devise) return json({ error: "Ce pays n'est pas encore disponible pour le Mobile Money." }, 400);

    const { data: course } = await admin
      .from("courses")
      .select("id, slug, title, price_cents, price_fcfa, currency, teacher_id, is_published")
      .eq("id", course_id)
      .maybeSingle();
    if (!course || !course.is_published) return json({ error: "Cours introuvable." }, 404);
    if (!course.price_cents) return json({ error: "Ce cours est gratuit." }, 400);
    const montant = prixFcfa(course);
    if (montant < 100) return json({ error: "Montant trop faible pour le Mobile Money." }, 400);

    // 3. Déjà inscrit ?
    const { data: existing } = await admin
      .from("enrollments").select("id").eq("user_id", user.id).eq("course_id", course.id).maybeSingle();
    if (existing) return json({ url: `${SITE_URL}/cours.html?c=${course.slug}` });

    // 4. On enregistre le paiement "en attente" AVANT d'ouvrir la page CinetPay
    const tx = "MA" + Date.now().toString(36).toUpperCase() + crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    const numero = String(phone ?? "").replace(/\D/g, "").slice(0, 15);
    const { error: insErr } = await admin.from("purchases").insert({
      user_id: user.id,
      course_id: course.id,
      teacher_id: course.teacher_id,
      amount_cents: montant,           // montant en FCFA (devise sans centimes)
      currency: devise.toLowerCase(),
      platform_fee_cents: 0,
      teacher_amount_cents: montant,
      provider: "cinetpay",
      provider_tx: tx,
      payer_phone: numero ? `+${INDICATIFS[country]}${numero}` : null,
      status: "pending",
    });
    if (insErr) throw insErr;

    // 5. Création du paiement chez CinetPay
    const nom = String(user.user_metadata?.full_name ?? "").trim() || "Client";
    const [prenom, ...reste] = nom.split(" ");
    const webhook = `${SUPABASE_URL}/functions/v1/mobile-webhook`;
    const res = await fetch("https://api-checkout.cinetpay.com/v2/payment", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "MouloAcademy/1.0" },
      body: JSON.stringify({
        apikey: Deno.env.get("CINETPAY_API_KEY"),
        site_id: Deno.env.get("CINETPAY_SITE_ID"),
        transaction_id: tx,
        amount: montant,
        currency: devise,
        description: nettoyer(`Cours ${course.title}`),
        notify_url: webhook,
        return_url: `${webhook}?retour=1&tx=${tx}`,
        channels: "MOBILE_MONEY",
        lang: "fr",
        metadata: tx,
        customer_id: user.id,
        customer_name: reste.join(" ") || prenom,
        customer_surname: prenom,
        customer_email: user.email ?? "",
        customer_country: country,
        ...(numero ? { customer_phone_number: `+${INDICATIFS[country]}${numero}` } : {}),
      }),
    });
    const out = await res.json().catch(() => ({}));
    if (out?.code !== "201" || !out?.data?.payment_url) {
      console.error("CinetPay init", res.status, out);
      await admin.from("purchases").update({ status: "failed" }).eq("provider_tx", tx);
      return json({ error: "Le service Mobile Money ne répond pas." }, 502);
    }

    return json({ url: out.data.payment_url });
  } catch (err) {
    console.error(err);
    return json({ error: "Erreur serveur." }, 500);
  }
});
