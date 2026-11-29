ALTER TABLE benhnhan DROP CONSTRAINT IF EXISTS ck_benh_nhan_nghe_nghiep;
ALTER TABLE benhnhan ALTER COLUMN nghe_nghiep TYPE varchar(255);
