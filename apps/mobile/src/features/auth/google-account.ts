import { GoogleOneTapSignIn, isSuccessResponse } from "react-native-nitro-google-signin";

export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "";

export async function askGoogleForToken(): Promise<string | null> {
  GoogleOneTapSignIn.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
  const response = await GoogleOneTapSignIn.presentExplicitSignIn();
  if (!isSuccessResponse(response)) return null;
  if (!response.data.idToken) throw new Error("Google gave no token");
  return response.data.idToken;
}

export async function forgetGoogleAccount(): Promise<void> {
  await GoogleOneTapSignIn.signOut().catch(() => {});
}
