
import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar";
import Header from "./Header";
import { useAppTheme } from "../../../shared/theme/useAppTheme";
import "../styles/enterprise.css";

function EnterpriseLayout() {
  const { isDark, toggleTheme } = useAppTheme();

  return (
    <div
      className="enterprise-layout"
      data-theme={isDark ? "dark" : "light"}
    >
      <Sidebar />

      <div className="enterprise-main">
        <Header isDark={isDark} toggleTheme={toggleTheme} />

        <main className="enterprise-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default EnterpriseLayout;
