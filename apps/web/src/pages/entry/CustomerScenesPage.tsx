import { useParams } from "react-router-dom";
import { Original3dVisualHost } from "../../features/scene-runtime/Original3dVisualHost";

export function CustomerScenesPage() {
  const { customerId } = useParams();
  return (
    <Original3dVisualHost
      mode="console"
      consoleView="customer-dashboards"
      customerIdParam={customerId}
    />
  );
}
