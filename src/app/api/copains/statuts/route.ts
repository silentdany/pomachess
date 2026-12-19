import { getStatuses, LichessError } from "@/lib/lichess";
import { getPerimeter } from "@/lib/perimeter";
import { getSession } from "@/lib/session";

// Statut des copains (en ligne, en partie), pour la grille de « Ma classe ».
// Appel Lichess sans token, limité aux copains du périmètre.
export async function GET() {
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });
  const perimeter = await getPerimeter(session.id);
  try {
    const statuses = await getStatuses([...perimeter.friends.keys()]);
    return Response.json(statuses, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = error instanceof LichessError && error.rateLimited ? 429 : 502;
    return new Response(null, { status });
  }
}
