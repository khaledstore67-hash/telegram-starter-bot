
import { InlineKeyboard } from "grammy"
import fs from "node:fs"

const ADMIN_ID = 8105385652
const FILE = "./products.json"

let products = []
let carts = new Map()
let orders = new Map()
let nextOrderId = 1

try {
  if (fs.existsSync(FILE)) {
    products = JSON.parse(fs.readFileSync(FILE, "utf8"))
  }
} catch {
  products = []
}

function saveProducts() {
  fs.writeFileSync(FILE, JSON.stringify(products, null, 2))
}

const categories = [
  "بيع حسابات",
  "شحن جواهر وشدات",
  "ألعاب وتطبيقات ودردشات",
  "أكواد جواهر وشدات",
  "أرقام افتراضية"
]

function mainKeyboard() {
  const kb = new InlineKeyboard()
  categories.forEach((c, i) => {
    kb.text(c, `cat_${i}`).row()
  })
  kb.text("🛒 سلة المشتريات", "cart")
    .row()
    .text("📦 طلباتي", "myorders")
  return kb
}

function adminKeyboard() {
  return new InlineKeyboard()
    .text("➕ إضافة منتج", "add_product")
    .row()
    .text("📦 الطلبات", "admin_orders")
    .row()
    .text("🗑 حذف منتج", "delete_product")
}

export function registerCommands(bot) {
  bot.command("start", async (ctx) => {
    await ctx.reply(
      "👑 أهلاً بك في VEXO STORE\n\nمتجرك لبيع المنتجات الرقمية.\nاختر القسم الذي تريده:",
      { reply_markup: mainKeyboard() }
    )
  })

  bot.command("help", (ctx) =>
    ctx.reply("استخدم /start لفتح المتجر.")
  )

  bot.command("admin", async (ctx) => {
    if (ctx.from.id !== ADMIN_ID) return
    await ctx.reply("لوحة تحكم VEXO STORE", {
      reply_markup: adminKeyboard()
    })
  })

  bot.callbackQuery(/^cat_(\d+)$/, async (ctx) => {
    const index = Number(ctx.match[1])
    const category = categories[index]
    const items = products.filter(p => p.category === category)

    if (!items.length) {
      await ctx.answerCallbackQuery()
      return ctx.reply("لا توجد منتجات في هذا القسم حالياً.")
    }

    for (const p of items) {
      const kb = new InlineKeyboard()
        .text("🛒 أضف للسلة", `buy_${p.id}`)

      const text =
        `🛍 ${p.name}\n\n${p.description}\n\n` +
        `💵 السعر بالدولار: ${p.usd}$\n` +
        `💴 السعر بالليرة: ${p.syp} ل.س`

      if (p.photo) {
        await ctx.replyWithPhoto(p.photo, {
          caption: text,
          reply_markup: kb
        })
      } else {
        await ctx.reply(text, { reply_markup: kb })
      }
    }

    await ctx.answerCallbackQuery()
  })

  bot.callbackQuery(/^buy_(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[1])
    const product = products.find(p => p.id === id)

    if (!product) {
      return ctx.answerCallbackQuery({
        text: "المنتج غير موجود"
      })
    }

    const cart = carts.get(ctx.from.id) || []
    cart.push(id)
    carts.set(ctx.from.id, cart)

    await ctx.answerCallbackQuery({
      text: "تمت الإضافة إلى السلة"
    })
  })

  bot.callbackQuery("cart", async (ctx) => {
    const cart = carts.get(ctx.from.id) || []

    if (!cart.length) {
      await ctx.answerCallbackQuery()
      return ctx.reply("سلتك فارغة.")
    }

    let usd = 0
    let syp = 0
    let text = "🛒 سلة مشترياتك:\n\n"

    cart.forEach((id, i) => {
      const p = products.find(x => x.id === id)
      if (!p) return
      usd += Number(p.usd)
      syp += Number(p.syp)
      text += `${i + 1}- ${p.name}\n`
    })

    text += `\n💵 الإجمالي: ${usd}$\n💴 ${syp} ل.س`

    await ctx.answerCallbackQuery()
    await ctx.reply(text, {
      reply_markup: new InlineKeyboard()
        .text("✅ تأكيد الطلب", "checkout")
        .row()
        .text("🗑 إفراغ السلة", "clear_cart")
    })
  })

  bot.callbackQuery("clear_cart", async (ctx) => {
    carts.delete(ctx.from.id)
    await ctx.answerCallbackQuery("تم إفراغ السلة")
    await ctx.reply("تم إفراغ سلتك.")
  })

  bot.callbackQuery("checkout", async (ctx) => {
    const cart = carts.get(ctx.from.id) || []

    if (!cart.length) {
      return ctx.answerCallbackQuery({
        text: "السلة فارغة"
      })
    }

    const orderId = nextOrderId++
    const names = cart.map(id =>
      products.find(p => p.id === id)?.name
    ).filter(Boolean)

    orders.set(orderId, {
      userId: ctx.from.id,
      username: ctx.from.username || "بدون معرف",
      names,
      status: "قيد الانتظار"
    })

    carts.delete(ctx.from.id)

    await ctx.answerCallbackQuery("تم إرسال الطلب")
    await ctx.reply(`✅ تم إرسال طلبك رقم #${orderId}`)

    await bot.api.sendMessage(
      ADMIN_ID,
      `📦 طلب جديد #${orderId}\n` +
      `المستخدم: @${ctx.from.username || "بدون معرف"}\n` +
      `المنتجات:\n${names.join("\n")}`,
      {
        reply_markup: new InlineKeyboard()
          .text("✅ قبول", `accept_${orderId}`)
          .text("❌ رفض", `reject_${orderId}`)
      }
    )
  })

  bot.callbackQuery("myorders", async (ctx) => {
    const mine = [...orders.entries()].filter(
      ([id, o]) => o.userId === ctx.from.id
    )

    if (!mine.length) {
      await ctx.answerCallbackQuery()
      return ctx.reply("ليس لديك طلبات حالياً.")
    }

    const text = mine.map(([id, o]) =>
      `#${id} - ${o.status}\n${o.names.join(", ")}`
    ).join("\n\n")

    await ctx.answerCallbackQuery()
    await ctx.reply(text)
  })

  bot.callbackQuery("admin_orders", async (ctx) => {
    if (ctx.from.id !== ADMIN_ID) {
      return ctx.answerCallbackQuery("غير مسموح")
    }

    const all = [...orders.entries()]
    if (!all.length) {
      return ctx.answerCallbackQuery("لا توجد طلبات")
    }

    await ctx.answerCallbackQuery()

    for (const [id, o] of all) {
      await ctx.reply(
        `طلب #${id}\nالمستخدم: ${o.username}\n` +
        `${o.names.join("\n")}\nالحالة: ${o.status}`,
        {
          reply_markup: new InlineKeyboard()
            .text("✅ قبول", `accept_${id}`)
            .text("❌ رفض", `reject_${id}`)
        }
      )
    }
  })

  bot.callbackQuery(/^accept_(\d+)$/, async (ctx) => {
    if (ctx.from.id !== ADMIN_ID) {
      return ctx.answerCallbackQuery("غير مسموح")
    }

    const id = Number(ctx.match[1])
    const order = orders.get(id)
    if (!order) return ctx.answerCallbackQuery("الطلب غير موجود")

    order.status = "تم قبول الطلب"
    await bot.api.sendMessage(order.userId, `✅ تم قبول طلبك #${id}`)
    await ctx.answerCallbackQuery("تم قبول الطلب")
    await ctx.editMessageReplyMarkup({ reply_markup: undefined })
  })

  bot.callbackQuery(/^reject_(\d+)$/, async (ctx) => {
    if (ctx.from.id !== ADMIN_ID) {
      return ctx.answerCallbackQuery("غير مسموح")
    }

    const id = Number(ctx.match[1])
    const order = orders.get(id)
    if (!order) return ctx.answerCallbackQuery("الطلب غير موجود")

    order.status = "تم رفض الطلب"
    await bot.api.sendMessage(order.userId, `❌ تم رفض طلبك #${id}`)
    await ctx.answerCallbackQuery("تم رفض الطلب")
    await ctx.editMessageReplyMarkup({ reply_markup: undefined })
  })

  bot.callbackQuery("add_product", async (ctx) => {
    if (ctx.from.id !== ADMIN_ID) {
      return ctx.answerCallbackQuery("غير مسموح")
    }

    await ctx.answerCallbackQuery()
    await ctx.reply(
      "لإضافة منتج أرسل البيانات بهذا الترتيب:\n\n" +
      "اسم المنتج\n" +
      "اسم القسم كما يظهر بالمتجر\n" +
      "الوصف\n" +
      "السعر بالدولار\n" +
      "السعر بالليرة\n" +
      "رابط الصورة (اختياري)\n\n" +
      "أرسل /cancel للإلغاء."
    )

    ctx.session = ctx.session || {}
    ctx.session.addingProduct = true
  })

  bot.callbackQuery("delete_product", async (ctx) => {
    if (ctx.from.id !== ADMIN_ID) {
      return ctx.answerCallbackQuery("غير مسموح")
    }

    await ctx.answerCallbackQuery()
    if (!products.length) return ctx.reply("لا توجد منتجات.")

    const kb = new InlineKeyboard()
    products.forEach(p => {
      kb.text(`حذف ${p.name}`, `del_${p.id}`).row()
    })
    await ctx.reply("اختر المنتج:", { reply_markup: kb })
  })

  bot.callbackQuery(/^del_(\d+)$/, async (ctx) => {
    if (ctx.from.id !== ADMIN_ID) {
      return ctx.answerCallbackQuery("غير مسموح")
    }

    const id = Number(ctx.match[1])
    products = products.filter(p => p.id !== id)
    saveProducts()
    await ctx.answerCallbackQuery("تم الحذف")
    await ctx.editMessageText("تم حذف المنتج.")
  })

  bot.command("cancel", async (ctx) => {
    if (ctx.session) ctx.session.addingProduct = false
    await ctx.reply("تم الإلغاء.")
  })

  bot.on("message:text", async (ctx) => {
    if (ctx.from.id !== ADMIN_ID) return
    if (!ctx.session?.addingProduct) return

    const lines = ctx.message.text.split("\n")
    if (lines.length < 5) {
      return ctx.reply("البيانات ناقصة. أرسلها من جديد كل معلومة بسطر.")
    }

    const [name, category, description, usd, syp, photo = ""] = lines

    if (!categories.includes(category.trim())) {
      return ctx.reply("اسم القسم غير صحيح. انسخه من قائمة المتجر.")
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

    saveProducts()
    ctx.session.addingProduct = false
    await ctx.reply("✅ تمت إضافة المنتج بنجاح.")
  })
}
