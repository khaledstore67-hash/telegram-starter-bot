
import { InlineKeyboard } from "grammy"
import fs from "node:fs"

const ADMIN_ID = 8105385652
const FILE = "./products.json"

let products = []
let carts = new Map()
let orders = new Map()
let adding = new Set()

try {
  if (fs.existsSync(FILE)) {
    products = JSON.parse(fs.readFileSync(FILE, "utf8"))
  }
} catch {}

const categories = [
  "بيع حسابات",
  "شحن جواهر وشدات",
  "ألعاب وتطبيقات ودردشات",
  "أكواد جواهر وشدات",
  "أرقام افتراضية"
]

function save() {
  fs.writeFileSync(FILE, JSON.stringify(products, null, 2))
}

function menu() {
  const kb = new InlineKeyboard()
  categories.forEach((c, i) => kb.text(c, `cat_${i}`).row())
  kb.text("🛒 السلة", "cart")
  return kb
}

export function registerCommands(bot) {
  bot.command("start", ctx =>
    ctx.reply("👑 أهلاً بك في VEXO STORE", {
      reply_markup: menu()
    })
  )

  bot.command("admin", ctx => {
    if (ctx.from.id !== ADMIN_ID) return
    return ctx.reply("لوحة الإدارة", {
      reply_markup: new InlineKeyboard()
        .text("➕ إضافة منتج", "add")
        .row()
        .text("📦 الطلبات", "orders")
    })
  })

  bot.command("cancel", ctx => {
    adding.delete(ctx.from.id)
    return ctx.reply("تم الإلغاء")
  })

  bot.callbackQuery(/^cat_(\d+)$/, async ctx => {
    const category = categories[Number(ctx.match[1])]
    const list = products.filter(p => p.category === category)

    await ctx.answerCallbackQuery()

    if (!list.length) return ctx.reply("لا توجد منتجات حالياً")

    for (const p of list) {
      const kb = new InlineKeyboard().text("🛒 أضف للسلة", `buy_${p.id}`)
      const caption = `${p.name}\n${p.description}\nالسعر: ${p.usd}$ | ${p.syp} ل.س`

      if (p.photo) {
        await ctx.replyWithPhoto(p.photo, {
          caption,
          reply_markup: kb
        })
      } else {
        await ctx.reply(caption, { reply_markup: kb })
      }
    }
  })

  bot.callbackQuery(/^buy_(\d+)$/, async ctx => {
    const id = Number(ctx.match[1])
    if (!products.some(p => p.id === id)) {
      return ctx.answerCallbackQuery("المنتج غير موجود")
    }

    const cart = carts.get(ctx.from.id) || []
    cart.push(id)
    carts.set(ctx.from.id, cart)
    await ctx.answerCallbackQuery("تمت الإضافة للسلة")
  })

  bot.callbackQuery("cart", async ctx => {
    const cart = carts.get(ctx.from.id) || []
    await ctx.answerCallbackQuery()

    if (!cart.length) return ctx.reply("السلة فارغة")

    let total = 0
    const names = cart.map(id => {
      const p = products.find(x => x.id === id)
      if (!p) return null
      total += Number(p.usd)
      return p.name
    }).filter(Boolean)

    await ctx.reply(
      `🛒 مشترياتك:\n${names.join("\n")}\n\nالإجمالي: ${total}$`,
      {
        reply_markup: new InlineKeyboard()
          .text("✅ تأكيد الطلب", "checkout")
          .row()
          .text("🗑 إفراغ السلة", "clear")
      }
    )
  })

  bot.callbackQuery("clear", async ctx => {
    carts.delete(ctx.from.id)
    await ctx.answerCallbackQuery("تم إفراغ السلة")
    await ctx.reply("السلة فارغة")
  })

  bot.callbackQuery("checkout", async ctx => {
    const cart = carts.get(ctx.from.id) || []
    if (!cart.length) return ctx.answerCallbackQuery("السلة فارغة")

    const id = Date.now()
    const names = cart.map(x => products.find(p => p.id === x)?.name).filter(Boolean)

    orders.set(id, {
      user: ctx.from.id,
      names,
      status: "قيد الانتظار"
    })

    carts.delete(ctx.from.id)
    await ctx.answerCallbackQuery("تم إرسال الطلب")
    await ctx.reply(`تم إرسال طلبك رقم ${id}`)

    await bot.api.sendMessage(
      ADMIN_ID,
      `طلب جديد #${id}\n${names.join("\n")}`,
      {
        reply_markup: new InlineKeyboard()
          .text("قبول", `accept_${id}`)
          .text("رفض", `reject_${id}`)
      }
    )
  })

  bot.callbackQuery("add", async ctx => {
    if (ctx.from.id !== ADMIN_ID) return ctx.answerCallbackQuery("ممنوع")
    adding.add(ctx.from.id)
    await ctx.answerCallbackQuery()
    await ctx.reply(
      "أرسل بيانات المنتج كل معلومة بسطر:\n" +
      "الاسم\nالقسم\nالوصف\nالسعر بالدولار\nالسعر بالليرة\nرابط الصورة (اختياري)"
    )
  })

  bot.on("message:text", async ctx => {
    if (ctx.from.id !== ADMIN_ID || !adding.has(ctx.from.id)) return

    const lines = ctx.message.text.split("\n")
    if (lines[0] === "/cancel") {
      adding.delete(ctx.from.id)
      return ctx.reply("تم الإلغاء")
    }

    if (lines.length < 5) return ctx.reply("البيانات ناقصة")

    const [name, category, description, usd, syp, photo = ""] = lines

    if (!categories.includes(category.trim())) {
      return ctx.reply("اسم القسم غير صحيح")
    }

    if (!Number.isFinite(Number(usd)) || !Number.isFinite(Number(syp))) {
      return ctx.reply("الأسعار يجب أن تكون أرقاماً")
    }

    products.push({
      id: Date.now(),
      name: name.trim(),
      category: category.trim(),
      description: description.trim(),
      usd: Number(usd),
      syp: Number(syp),
      photo: photo.trim()
    })

    save()
    adding.delete(ctx.from.id)
    await ctx.reply("تمت إضافة المنتج بنجاح")
  })

  bot.callbackQuery("orders", async ctx => {
    if (ctx.from.id !== ADMIN_ID) return ctx.answerCallbackQuery("ممنوع")
    await ctx.answerCallbackQuery()

    if (!orders.size) return ctx.reply("لا توجد طلبات")

    for (const [id, o] of orders) {
      await ctx.reply(
        `طلب #${id}\n${o.names.join("\n")}\n${o.status}`,
        {
          reply_markup: new InlineKeyboard()
            .text("قبول", `accept_${id}`)
            .text("رفض", `reject_${id}`)
        }
      )
    }
  })

  bot.callbackQuery(/^accept_(\d+)$/, async ctx => {
    if (ctx.from.id !== ADMIN_ID) return ctx.answerCallbackQuery("ممنوع")
    const id = Number(ctx.match[1])
    const o = orders.get(id)
    if (!o) return ctx.answerCallbackQuery("الطلب غير موجود")
    o.status = "مقبول"
    await bot.api.sendMessage(o.user, `تم قبول طلبك #${id}`)
    await ctx.answerCallbackQuery("تم القبول")
  })

  bot.callbackQuery(/^reject_(\d+)$/, async ctx => {
    if (ctx.from.id !== ADMIN_ID) return ctx.answerCallbackQuery("ممنوع")
    const id = Number(ctx.match[1])
    const o = orders.get(id)
    if (!o) return ctx.answerCallbackQuery("الطلب غير موجود")
    o.status = "مرفوض"
    await bot.api.sendMessage(o.user, `تم رفض طلبك #${id}`)
    await ctx.answerCallbackQuery("تم الرفض")
  })
}
