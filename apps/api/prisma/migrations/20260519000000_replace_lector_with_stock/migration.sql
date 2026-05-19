DO $$
BEGIN
	IF EXISTS (
		SELECT 1
		FROM pg_type type_def
		JOIN pg_enum enum_value ON enum_value.enumtypid = type_def.oid
		WHERE type_def.typname = 'UserRole'
			AND enum_value.enumlabel = 'LECTOR'
	) AND NOT EXISTS (
		SELECT 1
		FROM pg_type type_def
		JOIN pg_enum enum_value ON enum_value.enumtypid = type_def.oid
		WHERE type_def.typname = 'UserRole'
			AND enum_value.enumlabel = 'STOCK'
	) THEN
		ALTER TYPE "UserRole" RENAME VALUE 'LECTOR' TO 'STOCK';
	END IF;
END $$;