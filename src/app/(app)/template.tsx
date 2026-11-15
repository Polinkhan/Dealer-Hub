"use client";

import { motion } from "motion/react";

/** Gentle page-enter animation (fade + 8px rise). Disabled under reduced motion by MotionConfig. */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: "easeOut" }}>
      {children}
    </motion.div>
  );
}
