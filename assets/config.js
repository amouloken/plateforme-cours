// ============================================================
//  CONFIGURATION — à remplir avec VOS informations Supabase
//  (Supabase > Project Settings > API)
//  La clé "anon public" peut être publique : la sécurité est
//  assurée par les règles RLS de la base de données.
//  Ne mettez JAMAIS ici la clé "service_role" ni une clé Stripe secrète.
// ============================================================
export const CONFIG = {
  SITE_NAME: "MouloAcademy",
  SUPABASE_URL: "https://vyljqxkbvaogvbjmqgyz.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ5bGpxeGtidmFvZ3Ziam1xZ3l6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NTI5MjYsImV4cCI6MjExMTIyODkyNn0.yn2_4biz-jzO9Y2qkwYwu4cKwq8Hi5p4qR7-HpP3CBU",

  // ---------- Moyens de paiement ----------
  // La carte bancaire (Stripe) reste toujours proposée.
  // Mobile Money (Orange Money, MTN MoMo, Moov, Wave) passe par CinetPay :
  // mettez MOBILE_MONEY à true une fois le compte CinetPay ouvert et les
  // fonctions "mobile-payment" et "mobile-webhook" déployées (voir LISEZMOI.md).
  MOBILE_MONEY: false,

  // Taux fixe euro / franc CFA (XAF et XOF ont la même parité).
  EUR_TO_FCFA: 655.957,

  // Pays proposés pour le paiement Mobile Money (indicatif, devise, opérateurs).
  // Retirez ou ajoutez des pays selon ce que votre compte CinetPay autorise.
  // Les opérateurs servent seulement à l'affichage : le choix se fait sur la page CinetPay.
  PAYS_MOBILE_MONEY: [
    { iso: "CM", nom: "Cameroun",      indicatif: "+237", devise: "XAF", operateurs: ["Orange Money", "MTN MoMo"] },
    { iso: "CI", nom: "Côte d'Ivoire", indicatif: "+225", devise: "XOF", operateurs: ["Orange Money", "MTN MoMo", "Moov Money", "Wave"] },
    { iso: "SN", nom: "Sénégal",       indicatif: "+221", devise: "XOF", operateurs: ["Orange Money", "Free Money", "Wave"] },
    { iso: "BJ", nom: "Bénin",         indicatif: "+229", devise: "XOF", operateurs: ["MTN MoMo", "Moov Money"] },
    { iso: "TG", nom: "Togo",          indicatif: "+228", devise: "XOF", operateurs: ["T-Money", "Moov Money"] },
    { iso: "BF", nom: "Burkina Faso",  indicatif: "+226", devise: "XOF", operateurs: ["Orange Money", "Moov Money"] },
    { iso: "ML", nom: "Mali",          indicatif: "+223", devise: "XOF", operateurs: ["Orange Money", "Moov Money"] },
    { iso: "NE", nom: "Niger",         indicatif: "+227", devise: "XOF", operateurs: ["Airtel Money", "Moov Money"] },
  ],
};
