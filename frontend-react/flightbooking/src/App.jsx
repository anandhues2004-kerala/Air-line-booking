import { BrowserRouter } from "react-router-dom";
import { Authprovider } from "./componets/Authprovider";
import Approuter from "./componets/Approuter";

export default function App() {
  return (
    <BrowserRouter>
      <Authprovider>
        <Approuter />
      </Authprovider>
    </BrowserRouter>
  );
}
