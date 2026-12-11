import { NextResponse } from "next/server";
import { forwardNextjsConversion } from "../../../../lib/vyg-server.mjs";

/**
 * Next.js App Router Route Handler forwarding verified server-side conversions
 * to POST https://cdp.vyg.app/cdp/events with a deterministic event_id shared
 * with the browser pixel and Meta Ads CAPI.
 *
 * Set VYG_API_KEY in server environment variables (never expose to client bundles).
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (!body?.eventType || !body?.entityId) {
      return NextResponse.json(
        { error: "eventType and entityId are required" },
        { status: 400 }
      );
    }

    const result = await forwardNextjsConversion({
      payload: {
        eventType: String(body.eventType),
        entityId: String(body.entityId),
        email: body.email ? String(body.email) : undefined,
        userId: body.userId ? String(body.userId) : undefined,
        pixelClientId: body.pixelClientId ? String(body.pixelClientId) : undefined,
        sessionId: body.sessionId ? String(body.sessionId) : undefined,
        value: typeof body.value === "number" ? body.value : undefined,
        currency: body.currency ? String(body.currency) : undefined,
        eventId: body.eventId ? String(body.eventId) : undefined,
        properties:
          body.properties && typeof body.properties === "object"
            ? body.properties
            : undefined,
      },
      headers: request.headers,
      suppressOnGpc: false,
    });

    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to forward event" },
      { status: 500 }
    );
  }
}
