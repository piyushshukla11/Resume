"use client";

import { motion } from "motion/react";

export default function ProjectDetailTemplate({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      // No filter or transform here: either one, even blur(0px), makes the fixed
      // background scroll away with the page.
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}
