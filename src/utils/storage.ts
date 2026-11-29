 import type { Analysis, City } from "@/types/olt";
 
 const KEY_ANALYSES = "olt-analyses";
 const KEY_CITIES = "olt-hierarchy-cities";
 
 export function loadAnalyses(): Analysis[] {
   if (typeof window === "undefined") return [];
   try {
     const raw = localStorage.getItem(KEY_ANALYSES);
     return raw ? (JSON.parse(raw) as Analysis[]) : [];
   } catch {
     return [];
   }
 }
 
 export function saveAnalyses(list: Analysis[]) {
   if (typeof window === "undefined") return;
   localStorage.setItem(KEY_ANALYSES, JSON.stringify(list));
 }
 
 export function loadHierarchy(): City[] {
   if (typeof window === "undefined") return [];
   try {
     const raw = localStorage.getItem(KEY_CITIES);
     return raw ? (JSON.parse(raw) as City[]) : [];
   } catch {
     return [];
   }
 }
 
 export function saveHierarchy(cities: City[]) {
   if (typeof window === "undefined") return;
   localStorage.setItem(KEY_CITIES, JSON.stringify(cities));
 }