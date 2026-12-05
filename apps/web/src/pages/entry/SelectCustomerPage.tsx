import { useSearchParams } from "react-router-dom";
import { Original3dVisualHost } from "../../features/scene-runtime/Original3dVisualHost";

export function SelectCustomerPage() {
  const [searchParams] = useSearchParams();
  const cid = searchParams.get("customerId") || undefined;
  return <Original3dVisualHost mode="console" consoleView="customers" customerIdParam={cid} />;
}
