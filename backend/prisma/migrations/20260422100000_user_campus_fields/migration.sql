-- Custom profile: kampus, fakultas, jurusan, angkatan
ALTER TABLE "user" ADD COLUMN "campus" TEXT;
ALTER TABLE "user" ADD COLUMN "faculty" TEXT;
ALTER TABLE "user" ADD COLUMN "major" TEXT;
ALTER TABLE "user" ADD COLUMN "angkatan" TEXT;
