"use client";

import { useEffect } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { firebaseDb, isFirebaseConfigured } from "@/lib/firebase";

export function useLiveAttendance(date: string, onChange: () => void) {
  useEffect(() => {
    if (!date || !isFirebaseConfigured()) return;
    const attendance = query(collection(firebaseDb(), "attendance"), where("date", "==", date));
    const unsubscribe = onSnapshot(attendance, () => onChange(), () => undefined);
    const timer = window.setInterval(onChange, 30000);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
    };
  }, [date, onChange]);
}
