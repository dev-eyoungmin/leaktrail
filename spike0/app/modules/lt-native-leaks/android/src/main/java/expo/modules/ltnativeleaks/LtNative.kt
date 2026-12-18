package expo.modules.ltnativeleaks

// C++ part of the fixture (src/main/cpp/lt_leak.cpp)
object LtNative {
  init { System.loadLibrary("ltleak") }
  @JvmStatic external fun keep(kb: Int)
  @JvmStatic external fun scratch(kb: Int)
  @JvmStatic external fun keepSmall(count: Int, bytes: Int)
}
