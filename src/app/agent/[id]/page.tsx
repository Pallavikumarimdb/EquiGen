import Dashboard from "@/components/Dashboard";

export const dynamic = "force-dynamic";

type RouteParams = { params: Promise<{ id: string }> };

export default async function AgentPage({ params }: RouteParams) {
  const { id } = await params;
  return (
    <main className="min-h-screen bg-background">
      <Dashboard initialReportId={id} initialViewMode="agent" />
    </main>
  );
}
