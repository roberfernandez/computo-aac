-- Disposable empty cluster only. Never run as an application migration.
CREATE SCHEMA lab;
CREATE ROLE legacy NOLOGIN;
CREATE TABLE lab.snapshot (
 owner_id name NOT NULL, yr integer NOT NULL, rev bigint NOT NULL,
 calendar jsonb NOT NULL, periods jsonb NOT NULL, facts jsonb NOT NULL,
 PRIMARY KEY(owner_id,yr)
);
REVOKE ALL ON lab.snapshot FROM PUBLIC;
-- Simulate authenticated identity with session_user on this isolated cluster.
CREATE FUNCTION lab.save(y integer, expected bigint, c jsonb, p jsonb, f jsonb)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result bigint;
BEGIN
 IF expected=0 THEN
   INSERT INTO lab.snapshot VALUES(session_user,y,1,c,p,f)
   ON CONFLICT DO NOTHING RETURNING rev INTO result;
 ELSE
   UPDATE lab.snapshot SET calendar=c,periods=p,facts=f,rev=rev+1
   WHERE owner_id=session_user AND yr=y AND rev=expected
   RETURNING rev INTO result;
 END IF;
 IF result IS NULL THEN RAISE EXCEPTION 'revision conflict' USING ERRCODE='40001'; END IF;
 RETURN result;
END $$;
REVOKE EXECUTE ON FUNCTION lab.save FROM PUBLIC;
