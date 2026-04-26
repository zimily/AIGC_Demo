import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Header } from "components/layout/Header";
import { HomePage } from "pages/HomePage";
import { EditPage } from "pages/EditPage";
import { HistoryPage } from "pages/HistoryPage";

export default function App() {
  return (
    <BrowserRouter>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100vh",
          width: "100vw",
          overflow: "hidden",
        }}
      >
        <Header />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/edit/:taskId" element={<EditPage />} />
          <Route path="/history" element={<HistoryPage />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
