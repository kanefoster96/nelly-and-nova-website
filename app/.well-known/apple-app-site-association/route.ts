/**
 * Apple's Universal Links file: which website links open the app on an
 * iPhone that has it. Apple fetches exactly this address (no ".json", no
 * redirect, JSON, 200). Needs APPLE_TEAM_ID (developer.apple.com →
 * Membership) on Vercel; until then it answers 404, which Apple reads as
 * "no links", and the emails' buttons open the website instead (/app and
 * /app-setup have an "open the app" button that still gets them there).
 *
 * The paths are the emails' buttons; the app maps each to a screen in
 * mobile/src/app/+native-intent.tsx, so keep the two lists together.
 */
export const dynamic = "force-dynamic";

const BUNDLE_ID = "uk.co.nellyandnova.app";

export function GET() {
  const team = process.env.APPLE_TEAM_ID?.trim();
  if (!team) return new Response("Not found", { status: 404 });
  return Response.json(
    {
      applinks: {
        details: [
          {
            appIDs: [`${team}.${BUNDLE_ID}`],
            components: [
              { "/": "/app-setup", comment: "Set up account / reset password" },
              { "/": "/app", comment: "Open the app (welcome email)" },
              { "/": "/join/*", comment: "Set up checklist" },
              { "/": "/waiver", comment: "Register form" },
              { "/": "/profile/reports", comment: "Report cards" },
            ],
          },
        ],
      },
    },
    { headers: { "Cache-Control": "public, max-age=3600" } }
  );
}
