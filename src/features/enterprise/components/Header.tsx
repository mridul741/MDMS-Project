import { useState } from "react";
import { ChevronDown, LogOut, Moon, Settings, Sun, UserRound } from "lucide-react";
import { Link } from "react-router-dom";

interface HeaderProps {
  isDark: boolean;
  toggleTheme: () => void;
}

function Header({ isDark, toggleTheme }: HeaderProps) {
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  return (
    <header className="enterprise-header">
      <div>
        <span className="header-breadcrumb">MDMS / Enterprise</span>
        <h1>Enterprise Portal</h1>
      </div>

      <div className="header-profile">
        <button
          type="button"
          className="enterprise-theme-toggle"
          onClick={toggleTheme}
          aria-label="Toggle theme"
        >
          {isDark ? <Sun size={20} /> : <Moon size={20} />}
        </button>

        <details
          className="enterprise-profile-menu"
          open={isProfileOpen}
          onToggle={(event) => setIsProfileOpen(event.currentTarget.open)}
        >
          <summary aria-label="Open enterprise admin profile menu">
            <span className="profile-avatar">E</span>
            <span className="profile-details">
              <strong>Enterprise Admin</strong>
              <span>Administrator</span>
            </span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>

          <div className="enterprise-profile-dropdown">
            <div className="enterprise-profile-identity">
              <UserRound size={17} aria-hidden="true" />
              <span>
                <strong>Enterprise Admin</strong>
                <small>admin@mdms.in</small>
              </span>
            </div>
            <Link to="/enterprise/settings" onClick={() => setIsProfileOpen(false)}>
              <Settings size={16} aria-hidden="true" />
              Profile &amp; settings
            </Link>
            <button
              type="button"
              onClick={() => window.alert("This read-only demo has no active session.")}
            >
              <LogOut size={16} aria-hidden="true" />
              Log out
            </button>
          </div>
        </details>
      </div>
    </header>
  );
}

export default Header;
