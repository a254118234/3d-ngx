import { useSearchParams } from "react-router-dom";
import { usableCustomerId } from "../../auth/customer-scope";
import { Original3dVisualHost } from "../../features/scene-runtime/Original3dVisualHost";

export function SelectCustomerPage() {
  const [searchParams] = useSearchParams();
  const cid = usableCustomerId(searchParams.get("customerId") || undefined);
  return (
    <Original3dVisualHost
      mode="console"
      consoleView={cid ? "customer-dashboards" : "customers"}
      customerIdParam={cid}
    />
  );
}
