import AuthForm from "@/components/auth-form";import type {Message} from "@/components/form-message";import {pageMeta} from "@/lib/brand";
export const metadata={...pageMeta("/dashboard/reset-password","Reset Password","Manage access to your PROLX portal."),robots:{index:false,follow:false}};
export default async function Account({searchParams}:{searchParams:Promise<Message>}){return <AuthForm mode="reset" message={await searchParams}/>}
