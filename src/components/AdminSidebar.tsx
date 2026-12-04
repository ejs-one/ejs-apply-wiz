import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { SCHOOL } from "@/lib/school.config";
import { Users, AlertTriangle, CheckCircle, XCircle, Copy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import schoolCrest from "@/assets/school-crest.png";

export type FilterType = "all" | "flagged" | "verified" | "approved" | "rejected" | "duplicates";

interface AdminSidebarProps {
  filter: FilterType;
  onFilterChange: (f: FilterType) => void;
  counts: { all: number; flagged: number; verified: number; approved: number; rejected: number; duplicates: number };
}

const items: { key: FilterType; label: string; icon: any }[] = [
  { key: "all", label: "All Applications", icon: Users },
  { key: "flagged", label: "Flagged", icon: AlertTriangle },
  { key: "verified", label: "Verified", icon: CheckCircle },
  { key: "approved", label: "Approved", icon: CheckCircle },
  { key: "rejected", label: "Rejected", icon: XCircle },
  { key: "duplicates", label: "Duplicates", icon: Copy },
];

const AdminSidebar = ({ filter, onFilterChange, counts }: AdminSidebarProps) => {
  return (
    <Sidebar collapsible="icon">
      <SidebarContent>
        <div className="p-4 flex items-center gap-3 border-b border-sidebar-border">
          <img src={schoolCrest} alt="Crest" className="w-8 h-8" />
          <span className="font-bold text-sm">{SCHOOL.brandName} Admin</span>
        </div>
        <SidebarGroup>
          <SidebarGroupLabel>Sifting View</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => (
                <SidebarMenuItem key={item.key}>
                  <SidebarMenuButton
                    onClick={() => onFilterChange(item.key)}
                    isActive={filter === item.key}
                    className="justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <item.icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    <Badge variant="secondary" className="text-xs">
                      {counts[item.key]}
                    </Badge>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
};

export default AdminSidebar;
