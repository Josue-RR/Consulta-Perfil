import { ST, type Status } from "@/lib/dominio";
export default function Badge({ s }: { s: Status }) {
  return <span className={`badge ${ST[s][1]}`}>{ST[s][0]}</span>;
}
