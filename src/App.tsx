import { Route, Routes } from "react-router-dom";
import "./App.css";
import Header from "./components/Header";
import BreakfastMenu from "./components/breakfastMenu/BreakfastMenu";
import CartPage from "./pages/CartPage";
import OrderConfirmedPage from "./pages/OrderConfirmedPage";
import OrdersPage from "./pages/OrdersPage";
import SalesAssistantPage from "./pages/SalesAssistantPage";

function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route
          path="/"
          element={
            <>
              <BreakfastMenu />
            </>
          }
        />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/assistant" element={<SalesAssistantPage />} />
        <Route path="/order/:orderId" element={<OrderConfirmedPage />} />
      </Routes>
    </>
  );
}

export default App;
