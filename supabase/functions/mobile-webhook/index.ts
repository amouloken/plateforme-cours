// ============================================================
//  Fonction "mobile-webhook" : CinetPay l'appelle
//   - en POST (notification) après chaque paiement Mobile Money ;
//   - en GET pour vérifier que l'adresse répond ;
//   - au retour de l'élève (?retour=1), pour le rediriger vers le site.
//  Le statut n'est jamais lu dans la notification : on le demande
//  à CinetPay (API de vérification), puis on ouvre l'accès au cours.
//  Déployer avec : supabase functions deploy mobile-webhook --no-verify-jwt
// ============================================================
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const SITE_URL = Deno.env.get("SITE_URL")!;
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

type Resultat = "paid" | "failed" | "pending" | "unknown";

// Vérifie le paiement auprès de CinetPay et met à jour l'achat (sans risque si appelé plusieurs fois)
async function verifier(tx: string): Promise<{ statut: Resultat; slug?: string }> {
  const { data: achat } = await admin
    .from("purchases")
    .select("id, user_id, course_id, amount_cents, currency, status, course:courses(slug)")
    .eq("provider_tx", tx)
    .eq("provider", "cinetpay")
    .maybeSingle();
  if (!achat) return { statut: "unknown" };
  const slug = (achat.course as { slug?: string } | null)?.slug;
  if (achat.status === "paid" || achat.status === "refunded") return { statut: "paid", slug };

  const res = await fetch("https://api-checkout.cinetpay.com/v2/payment/check", {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "MouloAcademy/1.0" },
    body: JSON.stringify({
      apikey: Deno.env.get("CINETPAY_API_KEY"),
      site_id: Deno.env.get("CINETPAY_SITE_ID"),
      transaction_id: tx,
    }),
  });
  const out = await res.json().catch(() => ({}));
  const d = out?.data ?? {};

  if (d.status === "ACCEPTED") {
    // Contrôle du montant et de la devise réellement payés
    if (Number(d.amount) < achat.amount_cents || String(d.currency).toLowerCase() !== achat.currency) {
      console.error("Montant ou devise inattendus", tx, d);
      return { statut: "pending", slug };
    }
    const { error: pErr } = await admin.from("purchases")
      .update({ status: "paid", payment_method: d.payment_method ?? null })
      .eq("id", achat.id);
    if (pErr) throw pErr;
    const { error: eErr } = await admin.from("enrollments")
      .upsert({ user_id: achat.user_id, course_id: achat.course_id, source: "mobile" },
              { onConflict: "user_id,course_id", ignoreDuplicates: true });
    if (eErr) throw eErr;
    return { statut: "paid", slug };
  }

  if (d.status === "REFUSED") {
    if (achat.status === "pending") await admin.from("purchases").update({ status: "failed" }).eq("id", achat.id);
    return { statut: "failed", slug };
  }

  return { statut: "pending", slug }; // ex : en attente de confirmation sur le téléphone
}

async function lireChamps(req: Request): Promise<Record<string, string>> {
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) return await req.json();
    const form = await req.formData();
    return Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));
  } catch {
    return {};
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  try {
    // Retour de l'élève depuis la page CinetPay → redirection vers le site
    if (url.searchParams.get("retour")) {
      const champs = req.method === "POST" ? await lireChamps(req) : {};
      const tx = url.searchParams.get("tx") || champs.transaction_id || "";
      const { statut, slug } = tx ? await verifier(tx) : { statut: "unknown" as Resultat, slug: undefined };
      const c = encodeURIComponent(slug ?? "");
      const cible = statut === "failed"
        ? `${SITE_URL}/cours.html?c=${c}&paiement=echec`
        : statut === "unknown"
          ? `${SITE_URL}/mes-cours.html`
          : `${SITE_URL}/merci.html?c=${c}&tx=${encodeURIComponent(tx)}`;
      return new Response(null, { status: 303, headers: { Location: cible } });
    }

    // Test de disponibilité de CinetPay
    if (req.method !== "POST") return new Response("OK", { status: 200 });

    // Notification de paiement
    const champs = await lireChamps(req);
    const tx = champs.cpm_trans_id || champs.transaction_id;
    if (!tx) return new Response("OK", { status: 200 });
    if (champs.cpm_site_id && champs.cpm_site_id !== Deno.env.get("CINETPAY_SITE_ID")) {
      return new Response("OK", { status: 200 });
    }
    await verifier(tx);
    return new Response("OK", { status: 200 });
  } catch (err) {
    console.error(err);
    // Code 500 : CinetPay renverra la notification plus tard
    return new Response("Erreur", { status: 500 });
  }
});
