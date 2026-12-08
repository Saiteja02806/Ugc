import { NextResponse } from "next/server";

import {
  FREE_CONTENT_QUERY_PARAM,
  FREE_CONTENT_QUERY_VALUE,
  FREE_CONTENT_UNLOCK_COOKIE_NAME,
} from "@/lib/marketing/free-content-unlock";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const destination = new URL("/explore", request.url);
  destination.searchParams.set(FREE_CONTENT_QUERY_PARAM, FREE_CONTENT_QUERY_VALUE);
  const response = NextResponse.redirect(destination, {
    status: 307,
  });
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex");
  // Clear any legacy 30-day cookie so normal visits to / or /explore never show the badge.
  response.cookies.set(FREE_CONTENT_UNLOCK_COOKIE_NAME, "", {
    httpOnly: false,
    maxAge: 0,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return response;
}
