"use client";

import { useEffect, useRef } from "react";
import "@khmyznikov/pwa-install";

export function PWAInstallPrompt() {
  const installRef = useRef<any>(null);

  useEffect(() => {
    const handleShowInstall = () => {
      if (installRef.current) {
        installRef.current.showDialog(true);
      }
    };
    window.addEventListener("show-pwa-install", handleShowInstall);
    return () => window.removeEventListener("show-pwa-install", handleShowInstall);
  }, []);

  return (
    <pwa-install
      ref={installRef}
      name="PROLX LTD"
      icon="/icon-192x192.png"
      description="Technology, products and digital solutions"
      install-description="Install PROLX LTD for quick access to portals and verification."
      manual-apple="true"
      manual-chrome="true"
      use-custom={true}
      manifest-url="/manifest.json"
    ></pwa-install>
  );
}
