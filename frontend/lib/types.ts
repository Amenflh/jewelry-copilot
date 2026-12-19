export type Alert = {
  id: string; rule: string; severity: string; severity_label: string; entity_type: string; entity_ref: string; company_id: number;
  measured: string | null; expected: string | null; unit: string; detected_on: string; title: string; detection_rule: string; explanation: string;
  investigation: string[]; possible_causes: string[]; evidence: string[];
};
export type Week = { week_start: string; completed: number; started: number; committed_g: string; unexplained_g: string; rejected: number; inspected: number; rejection_rate_pct: string | null };
export type KpiResp = {
  as_of: string; kpis: import("@/components/KpiDrawer").Kpi[]; by_code: Record<string, import("@/components/KpiDrawer").Kpi>;
  orders: { total: number; in_progress: number; completed: number; planned: number; delayed: number };
  delayed_orders: { reference: string; days_late: number; status: string; planned_end: string }[];
  trends: Week[]; alerts: Alert[]; anomaly_counts: Record<string, number>;
};
