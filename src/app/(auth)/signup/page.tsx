import { Suspense } from "react";
import Signup from "@/components/auth/Signup";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Signup />
    </Suspense>
  );
}
