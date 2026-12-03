import type { MetadataRoute } from "next";import {brand} from "@/lib/brand";
export default function robots():MetadataRoute.Robots{return {rules:{userAgent:"*",allow:"/",disallow:["/api/","/dashboard","/auth/","/sign-in","/sign-up","/forgot-password","/certificates/"]},sitemap:brand.origin+"/sitemap.xml"};}
