"use client";
import { createContext, useContext, type ReactNode } from "react";
import { can, type Permission, type Role } from "@/lib/permissions";

export interface Me { id: string; name: string; email: string; role: Role }
const Ctx = createContext<Me | null>(null);
export const SessionProvider = ({ me, children }: { me: Me; children: ReactNode }) => <Ctx value={me}>{children}</Ctx>;
export const useMe = () => useContext(Ctx)!;
/** For hiding controls only. The API makes the real decision. */
export const useCan = () => { const me = useMe(); return (p: Permission) => can(me.role, p); };
