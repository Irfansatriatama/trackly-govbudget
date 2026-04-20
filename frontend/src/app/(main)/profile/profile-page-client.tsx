"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/auth-client";
import { api } from "@/lib/api/client";
import { uploadFile } from "@/lib/upload";
import { ImageDropZone } from "@/components/ui/image-drop-zone";
import {
  FormGroup,
  FormRow,
  FormSectionTitle,
} from "@/components/features/crud/form-layout";
import { MEMBER_TIMEZONE_OPTIONS } from "@/components/features/members/member-form-shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";

type UserMe = {
  id: string;
  name: string;
  email: string;
  username: string;
  role: string;
  status: string;
  image: string | null;
  phoneNumber: string | null;
  company: string | null;
  department: string | null;
  position: string | null;
  bio?: string | null;
  linkedin?: string | null;
  github?: string | null;
  timezone?: string | null;
  createdAt: string;
};

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?"
  );
}


const PROFILE_TZ_SELECT_ITEMS = MEMBER_TIMEZONE_OPTIONS.map((tz) => ({
  value: tz,
  label: tz,
}));

export function ProfilePageClient() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: session, refetch: refetchSession } = useSession();
  const userId = session?.user?.id;

  const q = useQuery({
    queryKey: ["user", "me", userId],
    queryFn: async () => {
      const res = await api.get<UserMe>(`/api/users/${userId}`);
      return res.data;
    },
    enabled: Boolean(userId),
  });

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [company, setCompany] = useState("");
  const [department, setDepartment] = useState("");
  const [position, setPosition] = useState("");
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [bio, setBio] = useState("");
  const [linkedin, setLinkedin] = useState("");
  const [github, setGithub] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);

  useEffect(() => {
    if (!q.data) return;
    const u = q.data;
    setName(u.name ?? "");
    setEmail(u.email ?? "");
    setPhoneNumber(u.phoneNumber ?? "");
    setPassword("");
    setConfirmPassword("");
    setCompany(u.company ?? "");
    setDepartment(u.department ?? "");
    setPosition(u.position ?? "");
    setTimezone(u.timezone ?? "Asia/Jakarta");
    setBio(u.bio ?? "");
    setLinkedin(u.linkedin ?? "");
    setGithub(u.github ?? "");
    setAvatarFile(null);
    setRemoveAvatar(false);
    setAvatarPreview(u.image);
  }, [q.data]);

  function onAvatarChange(f: File | null) {
    setAvatarFile(f);
    setRemoveAvatar(false);
    if (f) {
      setAvatarPreview(URL.createObjectURL(f));
    } else if (q.data?.image && !removeAvatar) {
      setAvatarPreview(q.data.image);
    } else {
      setAvatarPreview(null);
    }
  }

  const saveM = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Not signed in");
      const n = name.trim();
      const em = email.trim();
      if (!n) throw new Error("Full name is required");
      if (!em) throw new Error("Email is required");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
        throw new Error("Invalid email");
      }
      if (password && password.length < 8) {
        throw new Error("Password must be at least 8 characters");
      }
      if (password && password !== confirmPassword) {
        throw new Error("Passwords do not match");
      }

      const patchBody: Record<string, unknown> = {
        name: n,
        email: em,
        phoneNumber: phoneNumber.trim() || undefined,
        company: company.trim() || undefined,
        department: department.trim() || undefined,
        position: position.trim() || undefined,
        bio: bio.trim() || undefined,
        linkedin: linkedin.trim() || undefined,
        github: github.trim() || undefined,
        timezone,
      };
      if (avatarFile) {
        const { url } = await uploadFile(avatarFile, "avatars");
        patchBody.image = url;
      } else if (removeAvatar) {
        patchBody.image = "";
      }

      await api.patch(`/api/users/${userId}`, patchBody);
      if (password) {
        await api.patch(`/api/users/${userId}/password`, { password });
      }
    },
    onSuccess: async () => {
      toast.success("Profil disimpan");
      await qc.invalidateQueries({ queryKey: ["user", "me", userId] });
      await refetchSession();
      router.refresh();
      setPassword("");
      setConfirmPassword("");
      setAvatarFile(null);
      setRemoveAvatar(false);
    },
    onError: (e: Error) => toast.error(e.message || "Gagal menyimpan"),
  });

  if (!userId) {
    return <p className="text-sm text-zinc-600">Memuat sesi…</p>;
  }

  if (q.isPending) {
    return <Skeleton className="h-[720px] w-full max-w-2xl" />;
  }

  if (q.isError || !q.data) {
    return (
      <p className="text-sm text-red-600">
        Tidak dapat memuat profil. Pastikan Anda sudah masuk.
      </p>
    );
  }

  const u = q.data;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Profil</h2>
        <p className="text-sm text-zinc-600">
          Sama seperti formulir anggota tim: perbarui data diri, avatar, dan
          kata sandi. Peran dan status akun hanya dapat diubah oleh admin.
        </p>
      </div>

      <Card>
        <CardHeader className="space-y-1">
          <CardTitle className="text-base">Ringkasan akun</CardTitle>
          <CardDescription>
            <span className="font-mono text-xs">
              @{u.username?.trim() || "—"}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-8">
          <div>
            <FormSectionTitle>Identity</FormSectionTitle>
            <FormRow>
              <FormGroup>
                <Label htmlFor="pf-name">
                  Full Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="pf-name"
                  placeholder="e.g. Budi Santoso"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </FormGroup>
              <FormGroup>
                <Label htmlFor="pf-user">Username</Label>
                <Input
                  id="pf-user"
                  value={u.username ?? ""}
                  readOnly
                  className="bg-muted"
                  spellCheck={false}
                />
                <p className="text-muted-foreground text-xs">
                  Username cannot be changed after creation.
                </p>
              </FormGroup>
            </FormRow>
            <FormRow className="mt-4">
              <FormGroup>
                <Label htmlFor="pf-email">
                  Email <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="pf-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </FormGroup>
              <FormGroup>
                <Label htmlFor="pf-phone">Phone Number</Label>
                <Input
                  id="pf-phone"
                  type="tel"
                  placeholder="e.g. +62 812 3456 7890"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                />
              </FormGroup>
            </FormRow>
          </div>

          <div>
            <FormSectionTitle>
              Password{" "}
              <span className="text-muted-foreground font-normal normal-case">
                (Leave blank to keep current)
              </span>
            </FormSectionTitle>
            <FormRow>
              <FormGroup>
                <Label htmlFor="pf-pass">New password</Label>
                <div className="relative">
                  <Input
                    id="pf-pass"
                    type={showPass ? "text" : "password"}
                    placeholder="Minimum 8 characters"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pr-10"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="absolute top-1/2 right-1 -translate-y-1/2"
                    onClick={() => setShowPass((s) => !s)}
                    aria-label="Toggle password visibility"
                  >
                    {showPass ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </Button>
                </div>
              </FormGroup>
              <FormGroup>
                <Label htmlFor="pf-pass2">Confirm password</Label>
                <Input
                  id="pf-pass2"
                  type={showPass ? "text" : "password"}
                  placeholder="Re-enter password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </FormGroup>
            </FormRow>
          </div>

          <div>
            <FormSectionTitle>Profile</FormSectionTitle>
            <FormRow>
              <FormGroup>
                <Label htmlFor="pf-co">Company</Label>
                <Input
                  id="pf-co"
                  placeholder="e.g. PT Teknologi Maju"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                />
              </FormGroup>
              <FormGroup>
                <Label htmlFor="pf-dept">Department</Label>
                <Input
                  id="pf-dept"
                  placeholder="e.g. Engineering"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                />
              </FormGroup>
            </FormRow>
            <FormRow className="mt-4">
              <FormGroup>
                <Label htmlFor="pf-pos">Position / Job Title</Label>
                <Input
                  id="pf-pos"
                  placeholder="e.g. Backend Developer"
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                />
              </FormGroup>
              <FormGroup>
                <Label>Timezone</Label>
                <Select
                  value={timezone}
                  onValueChange={(v) => v && setTimezone(v)}
                  items={PROFILE_TZ_SELECT_ITEMS}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROFILE_TZ_SELECT_ITEMS.map((tz) => (
                      <SelectItem key={tz.value} value={tz.value}>
                        {tz.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormGroup>
            </FormRow>
            <FormGroup className="mt-4">
              <Label htmlFor="pf-bio">Bio</Label>
              <Textarea
                id="pf-bio"
                rows={2}
                placeholder="A short profile description…"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
            </FormGroup>
          </div>

          <div>
            <FormSectionTitle>Social Links</FormSectionTitle>
            <FormRow>
              <FormGroup>
                <Label htmlFor="pf-li">LinkedIn</Label>
                <Input
                  id="pf-li"
                  type="url"
                  placeholder="https://linkedin.com/in/username"
                  value={linkedin}
                  onChange={(e) => setLinkedin(e.target.value)}
                />
              </FormGroup>
              <FormGroup>
                <Label htmlFor="pf-gh">GitHub</Label>
                <Input
                  id="pf-gh"
                  type="url"
                  placeholder="https://github.com/username"
                  value={github}
                  onChange={(e) => setGithub(e.target.value)}
                />
              </FormGroup>
            </FormRow>
          </div>

          <div>
            <FormSectionTitle>Avatar</FormSectionTitle>
            <ImageDropZone
              preview={avatarPreview}
              initials={initials(name || "?")}
              label="foto"
              hint="JPG, PNG, atau WebP. Ditampilkan sebagai avatar."
              size={80}
              shape="circle"
              onFile={(f) => onAvatarChange(f)}
              canRemove={!!(u.image || avatarFile)}
              onRemove={() => {
                setAvatarFile(null);
                setRemoveAvatar(true);
                setAvatarPreview(null);
              }}
            />
          </div>

          <div className="flex justify-end border-t pt-4">
            <Button
              type="button"
              disabled={saveM.isPending}
              onClick={() => saveM.mutate()}
              className="gap-2"
            >
              <Save className="size-4" />
              {saveM.isPending ? "Menyimpan…" : "Simpan perubahan"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
