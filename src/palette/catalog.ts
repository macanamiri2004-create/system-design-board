// System-design components offered in the palette. Canvas content colors live here, not in tokens.css:
// they are Excalidraw's own picker colors, so hand-recolored shapes stay in the same family (DESIGN.md §2).

export type Tier = "edge" | "compute" | "data" | "async" | "ai" | "ops" | "external" | "layout";

export type Recipe =
  | "box"
  | "rounded"
  | "ellipse"
  | "diamond"
  | "cylinder"
  | "queue"
  | "stack"
  | "dashed"
  | "dotted"
  | "boundary";

export type ComponentDef = {
  kind: string;
  label: string;
  tier: Tier;
  recipe: Recipe;
  w: number;
  h: number;
  dividers?: number;
};

export const TIER_FILL: Record<Tier, string> = {
  edge: "#a5d8ff",
  compute: "#b2f2bb",
  data: "#ffec99",
  async: "#ffc9c9",
  ai: "#d0bfff",
  ops: "#ffd8a8",
  external: "transparent",
  layout: "transparent",
};

export const TIER_LABEL: Record<Tier, string> = {
  edge: "Edge",
  compute: "Compute",
  data: "Data",
  async: "Async",
  ai: "AI",
  ops: "Operations",
  external: "External",
  layout: "Layout",
};

export const TIER_ORDER: Tier[] = ["edge", "compute", "data", "async", "ai", "ops", "external", "layout"];

const def = (
  kind: string,
  label: string,
  tier: Tier,
  recipe: Recipe,
  w: number,
  h: number,
  dividers?: number,
): ComponentDef => ({ kind, label, tier, recipe, w, h, ...(dividers ? { dividers } : {}) });

export const CATALOG: ComponentDef[] = [
  def("client", "Client", "edge", "ellipse", 160, 90),
  def("web-app", "Web app", "edge", "rounded", 180, 90),
  def("mobile", "Mobile app", "edge", "rounded", 110, 160),
  def("iot-device", "IoT device", "edge", "ellipse", 160, 90),
  def("dns", "DNS", "edge", "ellipse", 140, 80),
  def("cdn", "CDN", "edge", "rounded", 180, 80),
  def("waf", "WAF / Firewall", "edge", "box", 200, 70),
  def("load-balancer", "Load balancer", "edge", "diamond", 200, 120),
  def("reverse-proxy", "Reverse proxy", "edge", "box", 190, 80),
  def("api-gateway", "API gateway", "edge", "box", 200, 80),
  def("rate-limiter", "Rate limiter", "edge", "diamond", 200, 120),

  def("service", "Service", "compute", "rounded", 180, 90),
  def("worker-pool", "Worker pool", "compute", "stack", 192, 102),
  def("auth", "Auth service", "compute", "rounded", 180, 90),
  def("serverless", "Function", "compute", "rounded", 160, 80),
  def("containers", "Containers", "compute", "stack", 192, 102),
  def("websocket", "WebSocket server", "compute", "rounded", 210, 90),
  def("scheduler", "Scheduler", "compute", "ellipse", 170, 90),
  def("batch-job", "Batch job", "compute", "box", 170, 80),
  def("stream-processor", "Stream processor", "compute", "rounded", 210, 90),

  def("database", "Database", "data", "cylinder", 160, 120),
  def("replica", "Read replica", "data", "cylinder", 160, 120),
  def("kv-store", "Key-value store", "data", "cylinder", 190, 120),
  def("graph-db", "Graph DB", "data", "cylinder", 160, 120),
  def("timeseries-db", "Time-series DB", "data", "cylinder", 190, 120),
  def("vector-db", "Vector DB", "data", "cylinder", 160, 120),
  def("cache", "Cache", "data", "dashed", 160, 80),
  def("object-store", "Object storage", "data", "box", 190, 90),
  def("search", "Search index", "data", "box", 180, 90),
  def("warehouse", "Data warehouse", "data", "box", 200, 90),
  def("data-lake", "Data lake", "data", "ellipse", 190, 100),

  def("queue", "Message queue", "async", "queue", 200, 70, 3),
  def("stream", "Event stream", "async", "queue", 260, 70, 5),
  def("pubsub", "Pub/Sub topic", "async", "queue", 220, 70, 4),
  def("dead-letter", "Dead-letter queue", "async", "queue", 200, 70, 3),
  def("event-bus", "Event bus", "async", "box", 260, 60),

  def("llm", "LLM", "ai", "rounded", 170, 90),
  def("llm-gateway", "LLM gateway", "ai", "box", 190, 80),
  def("model-server", "Model server", "ai", "stack", 192, 102),
  def("embedder", "Embedding model", "ai", "rounded", 200, 90),
  def("agent", "AI agent", "ai", "ellipse", 160, 90),
  def("feature-store", "Feature store", "ai", "cylinder", 180, 120),

  def("monitoring", "Monitoring", "ops", "box", 180, 80),
  def("logging", "Logging", "ops", "box", 170, 80),
  def("tracing", "Tracing", "ops", "box", 170, 80),
  def("alerting", "Alerting", "ops", "ellipse", 170, 90),
  def("secrets", "Secrets manager", "ops", "box", 200, 80),
  def("config", "Config service", "ops", "box", 190, 80),
  def("service-discovery", "Service discovery", "ops", "box", 210, 80),
  def("ci-cd", "CI/CD pipeline", "ops", "queue", 220, 70, 3),

  def("external-api", "Third-party API", "external", "dotted", 210, 90),
  def("payments", "Payment provider", "external", "dotted", 210, 90),
  def("email", "Email / SMS", "external", "dotted", 190, 90),
  def("push", "Push notifications", "external", "dotted", 220, 90),
  def("identity", "Identity provider", "external", "dotted", 210, 90),
  def("webhook", "Webhook", "external", "dotted", 170, 80),

  def("boundary", "Region / VPC", "layout", "boundary", 520, 340),
  def("zone", "Availability zone", "layout", "boundary", 420, 280),
  def("cluster", "Cluster", "layout", "boundary", 360, 240),
  def("trust-boundary", "Trust boundary", "layout", "boundary", 460, 300),
];

const BY_KIND = new Map(CATALOG.map((d) => [d.kind, d]));

export function findComponent(kind: string): ComponentDef | undefined {
  return BY_KIND.get(kind);
}

/** Case-insensitive match on the name or tier; a blank query keeps everything. */
export function searchComponents(query: string): ComponentDef[] {
  const q = query.trim().toLowerCase();
  if (!q) return CATALOG;
  return CATALOG.filter((d) => `${d.label} ${d.kind} ${TIER_LABEL[d.tier]}`.toLowerCase().includes(q));
}
