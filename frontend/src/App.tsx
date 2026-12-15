import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import AdminPage from "./pages/AdminPage";
import CeoPage from "./pages/CeoPage";
import ExamPage from "./pages/ExamPage";
import StudentHomePage from "./pages/StudentHomePage";
import TeacherPage from "./pages/TeacherPage";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<StudentHomePage />} />
          <Route path="/exam/:examId" element={<ExamPage />} />
          <Route path="/teacher" element={<TeacherPage />} />
          <Route path="/ceo" element={<CeoPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
