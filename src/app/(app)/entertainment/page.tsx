import { redirect } from "next/navigation";

// Entertainment is three pages now: Watch, Read and Listen.
export default function Page() {
  redirect("/entertainment/watch");
}
