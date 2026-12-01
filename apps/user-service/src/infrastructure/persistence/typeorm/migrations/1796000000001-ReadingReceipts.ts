import { MigrationInterface, QueryRunner } from 'typeorm';
export class ReadingReceipts1796000000001 implements MigrationInterface {
 name='ReadingReceipts1796000000001';
 async up(q:QueryRunner):Promise<void>{
  await q.query(`CREATE TABLE identity_access.reading_receipts (
   operator_id uuid NOT NULL REFERENCES identity_access.users(id) ON DELETE RESTRICT,
   operation_id uuid NOT NULL,
   fingerprint varchar(64) NOT NULL,
   result jsonb,
   created_at timestamptz NOT NULL DEFAULT now(),
   PRIMARY KEY(operator_id,operation_id)
  )`);
 }
 async down(q:QueryRunner):Promise<void>{await q.query('DROP TABLE identity_access.reading_receipts')}
}
