import { db } from "@/lib/db";

export async function deleteCustomerData(
  email: string
) {
  const sql = db();

  return sql.begin(
    async (transaction) => {
      const leads = await transaction`
        delete from leads
        where email = ${email}
      `;

      const orders = await transaction`
        update orders
        set
          name = 'Deleted',

          email =
            'deleted-' ||
            id::text ||
            '@deleted.invalid',

          details = null,

          resume_name = null,
          resume_type = null,
          resume_data = null,

          delivery_name = null,
          delivery_type = null,
          delivery_data = null,
          delivery_token = null

        where email = ${email}
      `;

      return {
        leads: leads.count,
        orders: orders.count,
      };
    }
  );
}