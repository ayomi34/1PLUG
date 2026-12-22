import { PageLoader } from "@/components/Loading";
import { SITE_NAME } from "@/lib/site";

export default function Loading() {
  return <PageLoader label={`Loading ${SITE_NAME}`} />;
}
