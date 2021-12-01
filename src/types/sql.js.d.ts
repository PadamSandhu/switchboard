declare module "sql.js" {
  export type SqlValue = number | string | Uint8Array | null;

  export interface BindParams {
    [key: string]: SqlValue;
  }

  export interface Statement {
    bind(values?: BindParams | SqlValue[]): boolean;
    step(): boolean;
    getAsObject(params?: BindParams | SqlValue[]): { [column: string]: SqlValue };
    free(): boolean;
    reset(): void;
  }

  export interface QueryExecResult {
    columns: string[];
    values: SqlValue[][];
  }

  export interface Database {
    run(sql: string, params?: BindParams | SqlValue[]): Database;
    exec(sql: string, params?: BindParams | SqlValue[]): QueryExecResult[];
    prepare(sql: string, params?: BindParams | SqlValue[]): Statement;
    export(): Uint8Array;
    close(): void;
  }

  export interface SqlJsConfig {
    locateFile?: (file: string, prefix: string) => string;
    wasmBinary?: Uint8Array | Buffer;
  }

  export interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => Database;
  }

  export default function initSqlJs(config?: SqlJsConfig): Promise<SqlJsStatic>;
}
