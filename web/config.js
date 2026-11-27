// Fill these in from Supabase: Project Settings → API Keys.
// The publishable key is meant to be public: the database's access rules keep the data private.
// Never put the secret key here.
window.PUDDLING_CONFIG = {
  supabaseUrl: "https://qbtfnbnbpsiacrdsuvmr.supabase.co", // e.g. "https://abcdefghijkl.supabase.co"
  supabaseKey: "sb_publishable_pgPcJkBLffRI8buhc3kKBw_7tN5FAzW", // publishable key ("sb_publishable_…"), or the older "anon" key

  // Demo mode (?demo) loads recent observations with this field, in this place, live from iNat.
  demoPlaceId: 72645,
  demoFieldName: "Puddling behavior?",
};
