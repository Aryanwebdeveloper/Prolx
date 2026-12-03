import {getTestimonials} from "@/app/testimonials-actions";
import Reviews from "./testimonials-carousel";
export default async function TestimonialsSection(){const {data}=await getTestimonials(true);return data?.length?<Reviews testimonials={data}/>:null;}
