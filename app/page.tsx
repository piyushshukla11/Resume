import { Portfolio } from "@/components/portfolio";
import { getContributions, groupContributions } from "@/lib/contributions";

export default async function Home() {
  return <Portfolio openSource={groupContributions(await getContributions())} />;
}
