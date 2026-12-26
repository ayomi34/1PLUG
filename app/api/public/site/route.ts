// GET /api/public/site — published website content + service availability,
// consumed by the landing page, header/footer and customer dashboard so
// admin changes reflect live. No secrets; safe to expose.
import { NextResponse } from "next/server";
import {
  getWebsitePublished,
  getPublishedFaqs,
  getVtuServices,
  getPlatform,
  getHomeBanners,
} from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const [website, faqs, services, platform, homeBanners] = await Promise.all([
    getWebsitePublished(),
    getPublishedFaqs(),
    getVtuServices(),
    getPlatform(),
    getHomeBanners(),
  ]);
  return NextResponse.json({
    website,
    faqs,
    homeBanners,
    services: {
      enabled: services.enabled,
      airtime: services.airtime,
      data: services.data,
      cable: services.cable,
      electricity: services.electricity,
      exam: services.exam,
      id_slip: services.id_slip,
    },
    platform: {
      siteName: platform.siteName,
      maintenanceMode: platform.maintenanceMode,
      maintenanceMessage: platform.maintenanceMessage,
    },
  });
}
