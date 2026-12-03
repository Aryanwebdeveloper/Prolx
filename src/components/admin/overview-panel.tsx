"use client";

import { useState, useEffect } from "react";
import { Eye, Mail, TrendingUp, BarChart3 } from "lucide-react";
import { getGlobalStats } from "@/app/actions";

export default function OverviewPanel() {
  const [stats, setStats] = useState<Awaited<ReturnType<typeof getGlobalStats>>>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadStats() {
      const data = await getGlobalStats();
      setStats(data);
      setLoading(false);
    }
    loadStats();
  }, []);

  const statsCards = [
    { label: "Total Users", value: stats?.users, icon: Eye, color: "teal" },
    { label: "Contact Submissions", value: stats?.contacts, icon: Mail, color: "orange" },
    { label: "Portfolio Items", value: stats?.portfolio, icon: TrendingUp, color: "blue" },
    { label: "Blog Posts", value: stats?.blog, icon: BarChart3, color: "purple" },
  ];

  if (loading) {
    return <div className="p-8 text-center text-gray-500">Loading overview...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statsCards.map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-white rounded-2xl border border-[#E2E8F0] p-5">
            <div className="flex items-center justify-between mb-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                color === "teal" ? "bg-[#CCFBF1]" : color === "orange" ? "bg-[#FFF7ED]" : color === "blue" ? "bg-blue-50" : "bg-purple-50"
              }`}>
                <Icon size={18} className={
                  color === "teal" ? "text-[#0D9488]" : color === "orange" ? "text-[#F97316]" : color === "blue" ? "text-blue-500" : "text-purple-500"
                } />
              </div>
            </div>
            <div className="text-2xl font-bold text-[#0F172A] mb-0.5" style={{ fontFamily: "'JetBrains Mono', monospace" }}>{value ?? "Unavailable"}</div>
            <div className="text-xs text-[#64748B]">{label}</div>
          </div>
        ))}
      </div>

    </div>
  );
}
