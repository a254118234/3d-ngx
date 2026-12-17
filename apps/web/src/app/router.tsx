
import { createBrowserRouter } from "react-router-dom";
import { routerBasename } from "../constants/routes";
import { appRouteObjects } from "./app-routes";

export const router = createBrowserRouter(appRouteObjects, {
  basename: routerBasename(),
});
