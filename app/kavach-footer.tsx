import { MakerProfile } from "./maker-profile";

export function KavachFooter() {
  return (
    <footer className="footer">
      <span>KAVACH <span className="footer-dot">·</span> SAFE UPGRADE EVIDENCE</span>
      <span>Built for maintainers, reviewed by humans.</span>
      <MakerProfile />
    </footer>
  );
}
