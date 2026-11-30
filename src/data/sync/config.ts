/**
 * The backup server: the DART project on Supabase. The key below is the project's
 * *publishable* key, which is meant to be public (it also sits in the keep-alive
 * workflow). On its own it only lets a caller use the three backup functions (each needs
 * the secret key derived from a recovery code, see docs/SYNC.md) and ask for a sign-in
 * code. The account functions need a signed-in session (docs/ACCOUNTS.md).
 */
export const SUPABASE_URL = 'https://zswvdzunwtertujqukmy.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_tLhZI_PJIO3g94xK6tVdog_zZohsY_0';
